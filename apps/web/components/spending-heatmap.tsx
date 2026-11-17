"use client";

import { formatAnalyticsMoney } from "./analytics-charts";

export type SpendingDay = {
  date: string;
  amount: string;
  transactionCount: number;
  state: "recorded" | "unrecorded" | "future";
  highSpending: boolean;
};

function dateLabel(date: string) {
  return new Intl.DateTimeFormat("vi-VN", { day: "numeric", month: "long" }).format(new Date(`${date}T00:00:00`));
}

function level(amount: string, max: bigint) {
  const value = cents(amount);
  if (value <= 0n || max <= 0n) return 0;
  const ratio = Number(value * 100n / max);
  if (ratio < 20) return 1;
  if (ratio < 45) return 2;
  if (ratio < 70) return 3;
  return 4;
}

function cents(value: string) {
  const [whole, fraction = ""] = value.replace(/^-/, "").split(".");
  const amount = BigInt(whole || "0") * 100n + BigInt((fraction + "00").slice(0, 2));
  return value.startsWith("-") ? -amount : amount;
}

export function SpendingHeatmap({
  month,
  daysInMonth,
  elapsedDays,
  averageDailyExpense,
  days,
  highestSpendingDay,
  onSelectDate,
}: {
  month: string;
  daysInMonth: number;
  elapsedDays: number;
  averageDailyExpense: string;
  days: SpendingDay[];
  highestSpendingDay: SpendingDay | null;
  onSelectDate: (date: string) => void;
}) {
  const first = new Date(`${month}-01T00:00:00.000Z`).getUTCDay();
  const leading = (first + 6) % 7;
  const max = days.reduce((value, day) => value > cents(day.amount) ? value : cents(day.amount), 0n);
  const dayByDate = new Map(days.map((day) => [day.date, day]));
  const label = new Intl.DateTimeFormat("vi-VN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00.000Z`));

  return <div className="analytics-heatmap-wrap">
    <div className="analytics-heatmap-summary">
      <p>Trung bình <strong>{formatAnalyticsMoney(averageDailyExpense)}</strong> mỗi ngày đã qua trong kỳ.</p>
      <p>Ngày chi cao nhất: <strong>{highestSpendingDay ? `${dateLabel(highestSpendingDay.date)} · ${formatAnalyticsMoney(highestSpendingDay.amount)}` : "Chưa ghi nhận khoản chi"}</strong></p>
    </div>
    <div className="analytics-heatmap-grid" role="group" aria-label={`Chi tiêu từng ngày trong ${label}`}>
      {["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((day) => <span className="analytics-heatmap-weekday" key={day} aria-hidden="true">{day}</span>)}
      {Array.from({ length: leading }, (_, index) => <span className="analytics-heatmap-blank" aria-hidden="true" key={`blank-${index}`} />)}
      {Array.from({ length: daysInMonth }, (_, index) => {
        const dayNumber = index + 1;
        const date = `${month}-${String(dayNumber).padStart(2, "0")}`;
        const item = dayByDate.get(date) ?? { date, amount: "0.00", transactionCount: 0, state: "unrecorded" as const, highSpending: false };
        const statusText = item.state === "future" ? "Ngày chưa xảy ra" : item.state === "unrecorded" ? "Không ghi nhận giao dịch chi" : `${item.transactionCount} giao dịch chi`;
        const accessibleLabel = `${dateLabel(date)} · ${statusText} · ${formatAnalyticsMoney(item.amount)}${item.highSpending ? " · ngày chi cao trong tháng" : ""}`;
        return item.state === "future" ? <span key={date} className="analytics-heatmap-future" aria-label={accessibleLabel}>{dayNumber}</span> : <button
          type="button"
          key={date}
          className={`button-secondary analytics-heatmap-cell level-${level(item.amount, max)}${item.state === "unrecorded" ? " is-unrecorded" : ""}${item.highSpending ? " is-high" : ""}`}
          aria-label={accessibleLabel}
          title={`${accessibleLabel}. Nhấn để xem giao dịch đã ghi nhận.`}
          onClick={() => onSelectDate(date)}
        >
          <span>{dayNumber}</span>
          {item.highSpending && <b aria-hidden="true">!</b>}
        </button>;
      })}
    </div>
    <div className="analytics-heatmap-legend" aria-label="Chú thích lịch chi tiêu">
      <span><i className="is-unrecorded" aria-hidden="true" />Không ghi nhận</span>
      <span><i className="level-1" aria-hidden="true" />Có chi tiêu</span>
      <span><i className="is-high" aria-hidden="true" />Ngày chi cao</span>
      <span><i className="is-future" aria-hidden="true" />Chưa xảy ra</span>
    </div>
    <p className="analytics-disclaimer">“Không ghi nhận” chỉ có nghĩa là app chưa có giao dịch chi cho ngày đó; không khẳng định rằng bạn không tiêu tiền.</p>
    {elapsedDays > 0 && <p className="analytics-method-note">Trung bình được tính trên {elapsedDays} ngày lịch đã qua trong tháng.</p>}
  </div>;
}
