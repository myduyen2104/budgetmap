"use client";

import { useMemo, useState } from "react";

export type TrendPoint = {
  month: string;
  income: string;
  expense: string;
  netCashFlow: string;
  complete: boolean;
  periodLabel: string;
};

export type DistributionItem = {
  categoryId: string;
  categoryIds: string[];
  category: string;
  icon: string | null;
  color: string | null;
  amount: string;
  percentage: string;
  archived: boolean;
  isOther: boolean;
};

function cents(value: string) {
  const negative = value.startsWith("-");
  const [whole, fraction = ""] = value.replace(/^-/, "").split(".");
  const amount = BigInt(whole || "0") * 100n + BigInt((fraction + "00").slice(0, 2));
  return negative ? -amount : amount;
}

export function formatAnalyticsMoney(value: string) {
  const amount = cents(value);
  const absolute = amount < 0n ? -amount : amount;
  const whole = (absolute / 100n).toLocaleString("vi-VN");
  const fractional = absolute % 100n;
  return `${amount < 0n ? "−" : ""}${whole}${fractional ? `,${fractional.toString().padStart(2, "0")}` : ""}đ`;
}

const monthLabel = (month: string) => {
  const [year, number] = month.split("-");
  return `${number}/${year}`;
};

const series = [
  { id: "income", label: "Thu nhập", color: "var(--analytics-income)" },
  { id: "expense", label: "Chi tiêu", color: "var(--analytics-expense)" },
  { id: "netCashFlow", label: "Chênh lệch thu – chi", color: "var(--analytics-net)" },
] as const;

type SeriesId = (typeof series)[number]["id"];

export function TrendChart({
  data,
  months,
  onMonthsChange,
}: {
  data: TrendPoint[];
  months: 3 | 6 | 12;
  onMonthsChange: (months: 3 | 6 | 12) => void;
}) {
  const [visible, setVisible] = useState<Record<SeriesId, boolean>>({ income: true, expense: true, netCashFlow: true });
  const [activeIndex, setActiveIndex] = useState(Math.max(0, data.length - 1));
  const values = useMemo(() => data.flatMap((item) => [cents(item.income), cents(item.expense), cents(item.netCashFlow)]), [data]);
  const min = values.length ? values.reduce((a, b) => (a < b ? a : b)) : 0n;
  const max = values.length ? values.reduce((a, b) => (a > b ? a : b)) : 0n;
  const span = max - min || 1n;
  const plot = { left: 54, right: 670, top: 20, bottom: 204 };
  const x = (index: number) => data.length <= 1 ? (plot.left + plot.right) / 2 : plot.left + (plot.right - plot.left) * index / (data.length - 1);
  const y = (value: bigint) => plot.bottom - Number((value - min) * 1_000_000n / span) / 1_000_000 * (plot.bottom - plot.top);
  const selected = data[activeIndex] ?? null;

  if (!data.length) return <div className="analytics-empty-inline">Chưa đủ dữ liệu để dựng xu hướng.</div>;
  const hasValues = values.some((value) => value !== 0n);
  return (
    <div className="analytics-trend-wrap">
      <div className="analytics-series-controls" role="group" aria-label="Bật hoặc tắt đường dữ liệu">
        {series.map((item) => (
          <button
            type="button"
            key={item.id}
            className={`button-secondary analytics-series-toggle${visible[item.id] ? " is-visible" : ""}`}
            aria-pressed={visible[item.id]}
            onClick={() => setVisible((current) => ({ ...current, [item.id]: !current[item.id] }))}
          >
            <span style={{ background: item.color }} aria-hidden="true" />{item.label}
          </button>
        ))}
      </div>
      {hasValues ? (
        <div className="analytics-chart-scroll" role="region" aria-label="Biểu đồ xu hướng có thể cuộn ngang" tabIndex={0}>
          <svg className="analytics-trend-svg" viewBox="0 0 700 244" role="img" aria-label={`Xu hướng thu nhập, chi tiêu và dòng tiền trong ${months} tháng`}>
            <title>Xu hướng thu nhập, chi tiêu và chênh lệch thu chi</title>
            {[0, 0.5, 1].map((ratio) => {
              const gridY = plot.top + ratio * (plot.bottom - plot.top);
              const amount = min + span * BigInt(Math.round(ratio * 2)) / 2n;
              return <g key={ratio} aria-hidden="true"><line x1={plot.left} x2={plot.right} y1={gridY} y2={gridY} className="analytics-grid-line"/><text x="0" y={gridY + 4} className="analytics-axis-label">{formatAnalyticsMoney(`${amount < 0n ? "-" : ""}${(amount < 0n ? -amount : amount) / 100n}.${((amount < 0n ? -amount : amount) % 100n).toString().padStart(2, "0")}`)}</text></g>;
            })}
            {series.map((item) => {
              if (!visible[item.id]) return null;
              const coordinates = data.map((point, index) => `${x(index)},${y(cents(point[item.id]))}`).join(" ");
              return <g key={item.id} className={`analytics-trend-series analytics-trend-series-${item.id}`}>
                {data.length > 1 && <polyline points={coordinates} fill="none" stroke={item.color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />}
                {data.map((point, index) => <circle
                  key={`${item.id}-${point.month}`}
                  cx={x(index)}
                  cy={y(cents(point[item.id]))}
                  r={index === activeIndex ? 5 : 3.5}
                  fill="var(--theme-surface)"
                  stroke={item.color}
                  strokeWidth="2.5"
                  onMouseEnter={() => setActiveIndex(index)}
                />)}
              </g>;
            })}
            {data.map((point, index) => <text key={point.month} x={x(index)} y="229" textAnchor="middle" className="analytics-axis-label">{point.month.slice(5)}/{point.month.slice(2, 4)}</text>)}
          </svg>
        </div>
      ) : <div className="analytics-empty-inline">Chưa có giao dịch thu hoặc chi trong khoảng này.</div>}
      <p className="analytics-chart-help">Vuốt ngang biểu đồ để xem đủ các tháng. Có thể mở bảng bên dưới để đọc số liệu bằng bàn phím.</p>
      {selected && <div className="analytics-chart-tooltip" role="status" aria-live="polite">
        <strong>{monthLabel(selected.month)}{!selected.complete && <small> · chưa hoàn tất</small>}</strong>
        {series.filter((item) => visible[item.id]).map((item) => <span key={item.id}><i style={{ background: item.color }} aria-hidden="true" />{item.label}: {formatAnalyticsMoney(selected[item.id])}</span>)}
      </div>}
      <div className="analytics-period-buttons" role="group" aria-label="Số tháng hiển thị">
        {([3, 6, 12] as const).map((count) => <button type="button" key={count} aria-pressed={months === count} className={`button-secondary${months === count ? " is-selected" : ""}`} onClick={() => onMonthsChange(count)}>{count} tháng</button>)}
      </div>
      <details className="analytics-data-table">
        <summary>Xem số liệu dạng bảng</summary>
        <div className="analytics-table-scroll" role="region" aria-label="Bảng số liệu có thể cuộn ngang" tabIndex={0}><table>
          <caption>Thu nhập, chi tiêu và chênh lệch thu chi theo tháng</caption>
          <thead><tr><th scope="col">Tháng</th><th scope="col">Thu nhập</th><th scope="col">Chi tiêu</th><th scope="col">Thu – chi</th></tr></thead>
          <tbody>{data.map((item) => <tr key={item.month}><th scope="row">{monthLabel(item.month)}{!item.complete && " · đang diễn ra"}</th><td>{formatAnalyticsMoney(item.income)}</td><td>{formatAnalyticsMoney(item.expense)}</td><td>{formatAnalyticsMoney(item.netCashFlow)}</td></tr>)}</tbody>
        </table></div>
      </details>
    </div>
  );
}

const donutColors = ["#806fe5", "#45a38b", "#e39b61", "#5b9bd5", "#cf7191", "#9b8c7a"];

export function CategoryDonut({
  items,
  donutItems,
  total,
  onSelect,
}: {
  items: DistributionItem[];
  donutItems: DistributionItem[];
  total: string;
  onSelect: (item: DistributionItem) => void;
}) {
  const [showOther, setShowOther] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const chartItems = donutItems;
  const circumference = 2 * Math.PI * 70;
  let offset = 0;
  if (!items.length || cents(total) === 0n) return <div className="analytics-empty-inline">Chưa ghi nhận khoản chi trong tháng này.</div>;
  const segments = chartItems.map((item, index) => {
    const totalCents = cents(total);
    const itemCents = cents(item.amount);
    const percentage = totalCents > 0n ? Number((itemCents * 1_000_000n) / totalCents) / 10_000 : 0;
    const length = circumference * percentage / 100;
    const segment = { item, index, length, offset, color: item.color ?? donutColors[index % donutColors.length] };
    offset += length;
    return segment;
  });
  const other = donutItems.find((item) => item.isOther);
  return <div className="analytics-donut-layout">
    <div className="analytics-donut-visual">
      <svg viewBox="0 0 180 180" role="img" aria-label={`Cơ cấu danh mục trong tổng chi ${formatAnalyticsMoney(total)}`}>
        <title>Cơ cấu chi tiêu theo danh mục</title>
        <circle cx="90" cy="90" r="70" fill="none" className="analytics-donut-track" strokeWidth="24" />
        {segments.map(({ item, index, length, offset, color }) => <circle
          key={`${item.categoryId}-${index}`}
          cx="90" cy="90" r="70" fill="none" stroke={color} strokeWidth="24"
          strokeDasharray={`${length} ${circumference - length}`}
          strokeDashoffset={-offset}
          transform="rotate(-90 90 90)"
          className={active === item.categoryId ? "is-active" : ""}
        />)}
        <text x="90" y="84" textAnchor="middle" className="analytics-donut-total-label">Tổng chi</text>
        <text x="90" y="106" textAnchor="middle" className="analytics-donut-total-value">{formatAnalyticsMoney(total)}</text>
      </svg>
    </div>
    <div className="analytics-donut-legend" aria-label="Danh mục chi tiêu">
      {donutItems.filter((item) => !item.isOther || !showOther).map((item, index) => <button type="button" className={`button-secondary analytics-donut-row${active === item.categoryId ? " is-active" : ""}`} key={item.categoryId} onMouseEnter={() => setActive(item.categoryId)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(item.categoryId)} onBlur={() => setActive(null)} onClick={() => item.isOther ? setShowOther(true) : onSelect(item)}>
        <span className="analytics-donut-swatch" style={{ background: item.color ?? donutColors[index % donutColors.length] }} aria-hidden="true" />
        <span className="analytics-donut-name">{item.category}{item.archived ? " · đã lưu trữ" : ""}</span>
        <span className="analytics-donut-share">{item.percentage}%</span>
        <strong>{formatAnalyticsMoney(item.amount)}</strong>
      </button>)}
      {showOther && other && <div className="analytics-other-categories">
        <p>Danh mục trong phần còn lại</p>
        {other.categoryIds.map((id) => {
          const item = items.find((candidate) => candidate.categoryId === id);
          return item && <button type="button" key={id} onClick={() => onSelect(item)}>{item.category} · {formatAnalyticsMoney(item.amount)}</button>;
        })}
        <button type="button" className="analytics-link-button" onClick={() => setShowOther(false)}>Thu gọn</button>
      </div>}
    </div>
  </div>;
}
