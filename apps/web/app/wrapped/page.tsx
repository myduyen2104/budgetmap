"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "../../lib/api";
import { currentMonth } from "../../lib/movements";
import { MonthPicker } from "../../components/month-picker";
import { ErrorState, LoadingSkeleton, PageHeader } from "../../components/ui";
import { CategoryBadge, categoryColorValue } from "../../components/category";
import { formatAnalyticsMoney } from "../../components/analytics-charts";

type WrappedBadge = { id: string; name: string; description: string; condition: string; achieved: boolean; progress: string };
type WrappedReport = {
  month: string;
  previousMonth: string;
  period: { label: string; dayCount: number; daysInMonth: number; complete: boolean; future: boolean };
  summary: {
    totalIncome: string;
    totalExpense: string;
    netCashFlow: string;
    transactionCount: number;
    incomeTransactionCount: number;
    expenseTransactionCount: number;
    previousExpense: string;
    expenseDifference: string | null;
    expenseDifferencePercentage: string | null;
    comparisonMode: "same_period" | "full_month";
  };
  categories: {
    top: { categoryId: string; category: string; icon: string | null; color: string | null; archived: boolean; amount: string; percentage: string }[];
    all: { categoryId: string; category: string; icon: string | null; color: string | null; currentExpense: string; previousExpense: string; difference: string }[];
  };
  peakDay: null | { date: string; amount: string; transactionCount: number; topTransactions: { id: string; amount: string; date: string; note: string | null; wallet: string; category: string }[] };
  habits: {
    averageDailyExpense: string;
    averageBasis: "elapsed_calendar_days" | "full_calendar_month" | "not_started";
    daysWithRecordedExpense: number;
    daysWithRecordedActivity: number;
    daysWithoutRecordedExpense: number;
    weekend: { totalExpense: string; days: number; averagePerDay: string };
    weekdays: { totalExpense: string; days: number; averagePerDay: string };
  };
  strongestCategoryChange: null | { categoryId: string; category: string; difference: string; direction: "higher" | "lower" | "same" };
  insight: string;
  badges: WrappedBadge[];
  savings: { plannedSaving: string; actualSavingsAvailable: false; note: string };
};

const monthLabel = (value: string) => `${value.slice(5)}/${value.slice(0, 4)}`;
const signedMoney = (value: string) => `${value.startsWith("-") ? "−" : "+"}${formatAnalyticsMoney(value.replace(/^-/, ""))}`;
const flowTone = (value: string) => value.startsWith("-") ? "âm" : /^0(?:\.00)?$/.test(value) ? "cân bằng" : "dương";
const dateLabel = (value: string) => new Intl.DateTimeFormat("vi-VN", { day: "numeric", month: "long" }).format(new Date(`${value}T00:00:00`));
const moneyCents = (value: string) => {
  const [whole, fraction = ""] = value.replace(/^-/, "").split(".");
  return BigInt(whole || "0") * 100n + BigInt((fraction + "00").slice(0, 2));
};
const privateInsight = (report: WrappedReport) => {
  if (report.period.future) return "Tháng này chưa bắt đầu nên chưa có dữ liệu để so sánh.";
  const change = report.summary.expenseDifference;
  if (change === null) return "Chưa có kỳ trước làm cơ sở để so sánh.";
  const direction = change.startsWith("-") ? "thấp hơn" : /^0(?:\.00)?$/.test(change) ? "bằng" : "cao hơn";
  return `Chi tiêu ghi nhận ${direction} tháng trước${report.strongestCategoryChange ? `; danh mục thay đổi mạnh nhất là ${report.strongestCategoryChange.category}` : ""}.`;
};
const reportInsight = (report: WrappedReport) => {
  if (report.period.future) return "Tháng này chưa bắt đầu nên chưa có dữ liệu để so sánh.";
  const difference = report.summary.expenseDifference;
  if (difference === null) return "Chưa có kỳ trước làm cơ sở để so sánh.";
  const higher = !difference.startsWith("-") && !/^0(?:\.00)?$/.test(difference);
  const lower = difference.startsWith("-");
  if (!higher && !lower) return report.summary.previousExpense === "0.00" && report.summary.totalExpense === "0.00" ? "Chưa có chi tiêu kỳ trước để so sánh." : "Tổng chi tiêu ghi nhận bằng kỳ trước.";
  const changes = report.categories.all
    .filter((item) => higher ? !item.difference.startsWith("-") && !/^0(?:\.00)?$/.test(item.difference) : item.difference.startsWith("-"))
    .sort((a, b) => {
      const left = moneyCents(a.difference);
      const right = moneyCents(b.difference);
      return left === right ? 0 : left > right ? -1 : 1;
    });
  const driver = changes[0];
  const amount = formatAnalyticsMoney(difference.replace(/^-/, ""));
  const clause = driver ? `; ${higher ? "mức tăng lớn nhất" : "mức giảm lớn nhất"} ở ${driver.category} (${signedMoney(driver.difference)})` : "";
  return `Chi tiêu ghi nhận ${higher ? "cao hơn" : "thấp hơn"} tháng trước ${amount}${clause}.`;
};

function roundedRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
}

function canvasText(context: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
  const words = text.split(/\s+/);
  let line = "";
  let cursorY = y;
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && context.measureText(next).width > maxWidth) {
      context.fillText(line, x, cursorY);
      line = word;
      cursorY += lineHeight;
    } else line = next;
  }
  if (line) context.fillText(line, x, cursorY);
  return cursorY + lineHeight;
}

function createWrappedPng(report: WrappedReport, privateMode: boolean) {
  return new Promise<Blob>((resolve, reject) => {
    void (async () => {
      await document.fonts.load('700 46px "Google Sans Flex"');
      await document.fonts.load('400 24px "Google Sans Flex"');
      await document.fonts.ready;
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = 1600;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Không thể tạo ảnh tổng kết trên thiết bị này.");
      const styles = getComputedStyle(document.documentElement);
      const background = styles.getPropertyValue("--theme-bg").trim() || "#fbfaff";
      const surface = styles.getPropertyValue("--theme-surface").trim() || "#ffffff";
      const text = styles.getPropertyValue("--theme-text").trim() || "#29243a";
      const muted = styles.getPropertyValue("--theme-muted").trim() || "#70697e";
      const primary = styles.getPropertyValue("--theme-primary").trim() || "#806fe5";
      const strong = styles.getPropertyValue("--theme-primary-strong").trim() || "#5b4bb7";
      const line = styles.getPropertyValue("--theme-border").trim() || "#ddd5ff";
      const fmt = (value: string) => privateMode ? "Đã ẩn" : formatAnalyticsMoney(value);

      context.fillStyle = background;
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = `${primary}26`;
      context.beginPath(); context.arc(1100, 90, 200, 0, Math.PI * 2); context.fill();
      context.beginPath(); context.arc(60, 1500, 180, 0, Math.PI * 2); context.fill();
      context.fillStyle = surface;
      roundedRect(context, 54, 52, 1092, 1496, 40); context.fill();
      context.strokeStyle = line; context.lineWidth = 2; context.stroke();

      context.fillStyle = strong;
      context.font = '700 24px "Google Sans Flex", sans-serif';
      context.fillText("BUDGETMAP WRAPPED", 104, 132);
      context.fillStyle = text;
      context.font = '700 60px "Google Sans Flex", sans-serif';
      context.fillText(`Tháng ${monthLabel(report.month)}`, 104, 220);
      context.fillStyle = muted;
      context.font = '400 24px "Google Sans Flex", sans-serif';
      context.fillText(report.period.complete ? "Bản tổng kết tháng của bạn" : `Số liệu đến ${report.period.label}`, 104, 270);

      const statY = 330;
      const statWidth = 316;
      const gap = 20;
      const stats = [
        ["THU NHẬP ĐÃ GHI", fmt(report.summary.totalIncome)],
        ["CHI TIÊU ĐÃ GHI", fmt(report.summary.totalExpense)],
        ["CHÊNH LỆCH THU – CHI", privateMode ? `Dòng tiền ${flowTone(report.summary.netCashFlow)}` : fmt(report.summary.netCashFlow)],
      ];
      stats.forEach(([label, value], index) => {
        const x = 104 + index * (statWidth + gap);
        context.fillStyle = background;
        roundedRect(context, x, statY, statWidth, 178, 22); context.fill();
        context.fillStyle = muted; context.font = '700 16px "Google Sans Flex", sans-serif'; context.fillText(label, x + 22, statY + 39);
        context.fillStyle = text; context.font = '700 30px "Google Sans Flex", sans-serif';
        canvasText(context, value, x + 22, statY + 96, statWidth - 44, 38);
      });
      context.fillStyle = muted; context.font = '400 18px "Google Sans Flex", sans-serif';
      context.fillText(`${report.summary.transactionCount} khoản thu/chi đã ghi nhận`, 104, 535);

      context.fillStyle = strong; context.font = '700 20px "Google Sans Flex", sans-serif';
      context.fillText("DANH MỤC NỔI BẬT", 104, 590);
      if (report.categories.top.length) {
        report.categories.top.slice(0, 3).forEach((item, index) => {
          const y = 620 + index * 72;
          context.fillStyle = index === 0 ? `${primary}24` : background;
          roundedRect(context, 104, y, 992, 58, 16); context.fill();
          context.fillStyle = categoryColorValue(item.color); context.beginPath(); context.arc(126, y + 29, 7, 0, Math.PI * 2); context.fill();
          context.fillStyle = text; context.font = '700 22px "Google Sans Flex", sans-serif'; context.fillText(`${index + 1}. ${item.category}${item.archived ? " · lưu trữ" : ""}`, 146, y + 36, 480);
          context.textAlign = "right"; context.fillStyle = muted; context.font = '400 19px "Google Sans Flex", sans-serif';
          context.fillText(`${item.percentage}%${privateMode ? "" : ` · ${formatAnalyticsMoney(item.amount)}`}`, 1070, y + 36); context.textAlign = "left";
        });
      } else {
        context.fillStyle = muted; context.font = '400 22px "Google Sans Flex", sans-serif'; context.fillText("Tháng này chưa ghi nhận khoản chi.", 104, 640);
      }

      context.fillStyle = strong; context.font = '700 20px "Google Sans Flex", sans-serif';
      context.fillText("DỮ LIỆU ĐÁNG NHỚ", 104, 875);
      const peak = report.peakDay
        ? `${dateLabel(report.peakDay.date)} · ${report.peakDay.transactionCount} khoản chi${privateMode ? "" : ` · ${formatAnalyticsMoney(report.peakDay.amount)}`}`
        : "Chưa ghi nhận khoản chi trong kỳ.";
      context.fillStyle = text; context.font = '700 25px "Google Sans Flex", sans-serif';
      let y = canvasText(context, peak, 104, 923, 980, 38);
      context.fillStyle = muted; context.font = '400 21px "Google Sans Flex", sans-serif';
      y = canvasText(context, privateMode ? privateInsight(report) : reportInsight(report), 104, y + 4, 980, 34);

      context.fillStyle = strong; context.font = '700 20px "Google Sans Flex", sans-serif';
      context.fillText("THÀNH TÍCH KIỂM CHỨNG", 104, 1105);
      const earned = report.badges.filter((badge) => badge.achieved);
      const badgeText = earned.length ? earned.slice(0, 3).map((badge) => badge.name).join(" · ") : "Chưa có badge đạt điều kiện trong tháng này.";
      context.fillStyle = text; context.font = '700 24px "Google Sans Flex", sans-serif';
      canvasText(context, badgeText, 104, 1150, 980, 36);
      context.fillStyle = muted; context.font = '400 18px "Google Sans Flex", sans-serif';
      context.fillText(privateMode ? "Ảnh chia sẻ đã ẩn số tiền." : "Chỉ gồm giao dịch thu và chi đã ghi nhận; chuyển ví không tính vào tổng.", 104, 1430);
      context.fillStyle = strong; context.font = '700 20px "Google Sans Flex", sans-serif';
      context.fillText("BudgetMap", 104, 1484);

      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Không thể tạo file PNG.")), "image/png");
    })().catch(reject);
  });
}

export default function WrappedPage() {
  const router = useRouter();
  const initialMonth = currentMonth();
  const [month, setMonth] = useState(initialMonth);
  const [monthReady, setMonthReady] = useState(false);
  const [report, setReport] = useState<WrappedReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [step, setStep] = useState(0);
  const [privateMode, setPrivateMode] = useState(true);
  const [exportStatus, setExportStatus] = useState("");
  const [exportBusy, setExportBusy] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("month");
    if (requested && /^\d{4}-(0[1-9]|1[0-2])$/.test(requested)) setMonth(requested);
    setMonthReady(true);
  }, []);

  const load = useCallback(async () => {
    const request = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const next = await api<WrappedReport>(`/analytics/wrapped?month=${month}`);
      if (request === requestId.current) setReport(next);
    } catch {
      if (request === requestId.current) setError("Không thể tải tổng kết tháng. Kiểm tra kết nối rồi thử lại.");
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    if (!monthReady) return;
    window.history.replaceState(null, "", `${window.location.pathname}?month=${month}`);
    setStep(0);
    void load();
    return () => { requestId.current++; };
  }, [load, month, monthReady]);

  useEffect(() => {
    if (!monthReady) return;
    const refresh = () => { if (!document.hidden) void load(); };
    window.addEventListener("focus", refresh);
    window.addEventListener("budgetmap-transactions-updated", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("budgetmap-transactions-updated", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load, monthReady]);

  const shareCardValues = (data: WrappedReport) => ({
    net: data.period.future ? "Chưa có dữ liệu" : privateMode ? `Dòng tiền ${flowTone(data.summary.netCashFlow)}` : formatAnalyticsMoney(data.summary.netCashFlow),
    income: data.period.future ? "Chưa có dữ liệu" : privateMode ? "Đã ẩn" : formatAnalyticsMoney(data.summary.totalIncome),
    expense: data.period.future ? "Chưa có dữ liệu" : privateMode ? "Đã ẩn" : formatAnalyticsMoney(data.summary.totalExpense),
  });

  const exportImage = async (action: "download" | "share") => {
    if (!report) return;
    setExportBusy(true);
    setExportStatus("Đang dựng ảnh PNG trên thiết bị…");
    try {
      const blob = await createWrappedPng(report, privateMode);
      const file = new File([blob], `budgetmap-wrapped-${month}.png`, { type: "image/png" });
      if (action === "share" && typeof navigator.share === "function" && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
        try {
          await navigator.share({ title: `BudgetMap Wrapped ${monthLabel(month)}`, text: `Tổng kết tài chính tháng ${monthLabel(month)} trên BudgetMap`, files: [file] });
          setExportStatus("Đã mở bảng chia sẻ của thiết bị.");
        } catch (shareError) {
          if (shareError instanceof Error && shareError.name === "AbortError") setExportStatus("Đã đóng bảng chia sẻ; ảnh chưa được gửi.");
          else throw shareError;
        }
      } else {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = file.name;
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1500);
        setExportStatus(`Đã tạo ${file.name}.`);
      }
    } catch (cause) {
      setExportStatus(cause instanceof Error ? cause.message : "Không thể xuất ảnh lúc này. Vui lòng thử lại.");
    } finally {
      setExportBusy(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, select, textarea, [contenteditable='true']")) return;
      if (event.key === "ArrowRight") setStep((current) => Math.min(7, current + 1));
      if (event.key === "ArrowLeft") setStep((current) => Math.max(0, current - 1));
      if (event.key === "Escape") router.push(`/analysis?month=${month}`);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [month, router]);

  const data = report;
  const storyTitles = ["Chào mừng", "Tổng quan tài chính", "Danh mục nổi bật", "Ngày đáng nhớ", "Thói quen chi tiêu", "Bạn đã thay đổi thế nào?", "Thành tích tài chính", "Tổng kết và chia sẻ"];
  const comparison = data ? (() => {
    if (data.period.future) return { title: "Tháng này chưa bắt đầu", detail: "Chưa có dữ liệu để so sánh với tháng trước." };
    if (data.summary.expenseDifferencePercentage === null || data.summary.expenseDifference === null) {
      return { title: "Chưa có cơ sở so sánh", detail: "Chưa có kỳ trước phù hợp để tính tỷ lệ." };
    }
    const difference = data.summary.expenseDifference;
    const title = difference.startsWith("-") ? "Chi ghi nhận thấp hơn" : /^0(?:\.00)?$/.test(difference) ? "Tổng chi bằng nhau" : "Chi ghi nhận cao hơn";
    const sign = data.summary.expenseDifferencePercentage.startsWith("-") ? "−" : "+";
    const percentage = data.summary.expenseDifferencePercentage.replace(/^-/, "");
    const basis = data.period.complete ? "so với toàn bộ tháng trước." : "theo cùng số ngày đã qua.";
    return { title, detail: `${sign}${percentage}% ${basis}` };
  })() : null;

  return <main className="wrapped-page">
    <PageHeader title="BudgetMap Wrapped" description="Một câu chuyện ngắn từ các giao dịch bạn đã ghi nhận." actions={<a className="button-secondary" href={`/analysis?month=${month}`}>← Về Phân tích</a>} />
    <div className="wrapped-toolbar">
      <label className="analytics-filter-item"><span className="eyebrow">CHỌN THÁNG</span><MonthPicker value={month} onChange={setMonth} /></label>
      <span className="muted">Xem lại tổng kết của bất kỳ tháng nào.</span>
    </div>

    {loading && !data ? <div className="card wrapped-error"><LoadingSkeleton label="Đang dựng tổng kết tháng…" /></div>
      : error ? <div className="wrapped-error"><ErrorState message={error} onRetry={() => void load()} /></div>
        : data ? <>
          {!data.period.complete && !data.period.future && <p className="analytics-incomplete-note wrapped-error" role="status">Tháng chưa hoàn tất. Tổng kết chỉ tính dữ liệu đã ghi nhận đến {data.period.label}; không ước tính phần ngày còn lại.</p>}
          {data.period.future && <p className="analytics-incomplete-note wrapped-error" role="status">Tháng này chưa bắt đầu. Các thẻ sẽ thể hiện trạng thái chưa có dữ liệu.</p>}
          <article className="wrapped-story" data-step={step} aria-labelledby="wrapped-story-title" aria-live="polite">
            <div className="wrapped-story-top"><span>{storyTitles[step]}</span><button type="button" className="button-secondary" onClick={() => router.push(`/analysis?month=${month}`)}>Đóng</button></div>
            <div className="wrapped-progress" role="progressbar" aria-label={`Tiến độ tổng kết, thẻ ${step + 1} trên 8`} aria-valuemin={1} aria-valuemax={8} aria-valuenow={step + 1}>{storyTitles.map((title, index) => <span className={index <= step ? "is-done" : ""} key={title} />)}</div>
            <div className="wrapped-story-content" key={`${month}-${step}`}>
              {step === 0 && <>
                <p className="wrapped-story-kicker">BUDGETMAP WRAPPED</p><h2 id="wrapped-story-title">Tháng <span className="wrapped-highlight">{monthLabel(month)}</span> của bạn</h2>
                <p>{data.summary.transactionCount ? `Cùng nhìn lại ${data.summary.transactionCount} giao dịch thu và chi đã được ghi nhận.` : "Một tháng mới là cơ hội để bắt đầu lưu lại câu chuyện tài chính của mình."}</p>
                {!data.period.complete && !data.period.future && <p>Số liệu hiện có đến ngày {data.period.label.split("–").at(-1)}.</p>}
              </>}

              {step === 1 && <>
                <p className="wrapped-story-kicker">TỔNG QUAN TÀI CHÍNH</p><h2 id="wrapped-story-title">Tiền vào, tiền ra và phần chênh lệch</h2>
                <div className="wrapped-stat-grid">
                  <div className="wrapped-stat"><span>Tổng thu đã ghi</span><strong>{formatAnalyticsMoney(data.summary.totalIncome)}</strong><small>{data.summary.incomeTransactionCount} khoản thu · không gồm số dư ví</small></div>
                  <div className="wrapped-stat"><span>Tổng chi đã ghi</span><strong>{formatAnalyticsMoney(data.summary.totalExpense)}</strong><small>{data.summary.expenseTransactionCount} khoản chi</small></div>
                  <div className="wrapped-stat"><span>Chênh lệch thu – chi</span><strong>{formatAnalyticsMoney(data.summary.netCashFlow)}</strong><small>Không đồng nghĩa với tiền tiết kiệm thực tế</small></div>
                  <div className="wrapped-stat"><span>So với tháng trước</span><strong>{comparison?.title}</strong><small>{comparison?.detail}</small></div>
                </div>
              </>}

              {step === 2 && <>
                <p className="wrapped-story-kicker">DANH MỤC NỔI BẬT</p><h2 id="wrapped-story-title">Khoản chi nào chiếm phần lớn?</h2>
                {data.categories.top.length ? <div className="wrapped-category-list">{data.categories.top.map((item, index) => <div className="wrapped-category-row" key={item.categoryId}><strong>{index + 1}. <CategoryBadge category={{ name: `${item.category}${item.archived ? " · đã lưu trữ" : ""}`, type: "EXPENSE", icon: item.icon, color: item.color }} compact /></strong><strong>{formatAnalyticsMoney(item.amount)}</strong><span>Tỷ trọng trong tổng chi</span><span>{item.percentage}%</span></div>)}</div> : <p>Chưa có giao dịch chi để tạo danh sách danh mục nổi bật.</p>}
              </>}

              {step === 3 && <>
                <p className="wrapped-story-kicker">NGÀY ĐÁNG NHỚ</p><h2 id="wrapped-story-title">Ngày có khoản chi ghi nhận cao nhất</h2>
                {data.peakDay ? <>
                  <div className="wrapped-stat-grid"><div className="wrapped-stat"><span>Ngày</span><strong>{dateLabel(data.peakDay.date)}</strong></div><div className="wrapped-stat"><span>Tổng chi ghi nhận</span><strong>{formatAnalyticsMoney(data.peakDay.amount)}</strong><small>{data.peakDay.transactionCount} giao dịch chi</small></div></div>
                  {data.peakDay.topTransactions.length > 0 && <div className="wrapped-day-list">{data.peakDay.topTransactions.map((transaction) => <div className="wrapped-day-row" key={transaction.id}><strong>{transaction.category} · {transaction.wallet}</strong><strong>{formatAnalyticsMoney(transaction.amount)}</strong><span>{transaction.note || "Không có ghi chú"}</span><span>{dateLabel(transaction.date)}</span></div>)}</div>}
                </> : <p>Chưa ghi nhận khoản chi trong kỳ này.</p>}
              </>}

              {step === 4 && <>
                <p className="wrapped-story-kicker">THÓI QUEN CHI TIÊU</p><h2 id="wrapped-story-title">Những ngày app có dữ liệu ghi nhận</h2>
                <div className="wrapped-stat-grid"><div className="wrapped-stat"><span>Chi trung bình mỗi ngày</span><strong>{formatAnalyticsMoney(data.habits.averageDailyExpense)}</strong><small>{data.habits.averageBasis === "elapsed_calendar_days" ? `Chia cho ${data.period.dayCount} ngày lịch đã qua.` : data.habits.averageBasis === "full_calendar_month" ? `Chia cho đủ ${data.period.daysInMonth} ngày của tháng.` : "Chưa có ngày nào trong kỳ."}</small></div><div className="wrapped-stat"><span>Ngày có chi ghi nhận</span><strong>{data.habits.daysWithRecordedExpense}</strong></div><div className="wrapped-stat"><span>Ngày có hoạt động thu/chi</span><strong>{data.habits.daysWithRecordedActivity}</strong></div><div className="wrapped-stat"><span>Ngày không ghi nhận khoản chi</span><strong>{data.habits.daysWithoutRecordedExpense}</strong><small>Không khẳng định rằng bạn không tiêu tiền.</small></div></div>
                <p>Cuối tuần: {formatAnalyticsMoney(data.habits.weekend.totalExpense)} trên {data.habits.weekend.days} ngày · Ngày thường: {formatAnalyticsMoney(data.habits.weekdays.totalExpense)} trên {data.habits.weekdays.days} ngày.</p>
              </>}

              {step === 5 && <>
                <p className="wrapped-story-kicker">BẠN ĐÃ THAY ĐỔI THẾ NÀO?</p><h2 id="wrapped-story-title">Một góc nhìn từ tháng trước</h2>
                <p>{reportInsight(data)}</p>
                {data.period.future ? <p>Tháng này chưa bắt đầu nên chưa có dữ liệu danh mục để so sánh.</p> : data.strongestCategoryChange ? <div className="wrapped-stat"><span>Danh mục thay đổi mạnh nhất theo số tiền</span><strong>{data.strongestCategoryChange.category}</strong><small>{data.strongestCategoryChange.direction === "higher" ? "Chi tiêu ghi nhận cao hơn" : data.strongestCategoryChange.direction === "lower" ? "Chi tiêu ghi nhận thấp hơn" : "Không đổi"} · {signedMoney(data.strongestCategoryChange.difference)}</small></div> : <p>Chưa có đủ dữ liệu danh mục để so sánh.</p>}
                <p className="analytics-neutral-note">Mức chi thấp hơn không tự động có nghĩa là tốt hơn; hoàn cảnh và nghĩa vụ tài chính có thể khác nhau.</p>
              </>}

              {step === 6 && <>
                <p className="wrapped-story-kicker">THÀNH TÍCH TÀI CHÍNH</p><h2 id="wrapped-story-title">Các dấu mốc có điều kiện rõ ràng</h2>
                <div className="wrapped-badge-list">{data.badges.map((badge) => <article className={`wrapped-badge${badge.achieved ? " is-achieved" : ""}`} key={badge.id}>
                  <span className="wrapped-badge-icon" aria-hidden="true">{badge.achieved ? "✓" : "○"}</span><span className="wrapped-badge-copy"><strong>{badge.name}</strong><small>{badge.description} Điều kiện: {badge.condition}</small><small>{badge.id === "positive-cash-flow" ? formatAnalyticsMoney(badge.progress) : badge.progress}</small></span><span className="wrapped-badge-status">{badge.achieved ? "Đã đạt" : "Chưa đạt"}</span>
                </article>)}</div>
                <p className="analytics-neutral-note">Không có badge tiết kiệm vì app chưa ghi nhận khoản tiết kiệm thực tế. Kế hoạch tiết kiệm dự kiến không được xem là tiền đã để dành.</p>
              </>}

              {step === 7 && <>
                <p className="wrapped-story-kicker">TỔNG KẾT THÁNG</p><h2 id="wrapped-story-title">Một bản tóm tắt để mang theo</h2>
                <p>{privateMode ? `Trong tháng ${monthLabel(month)}, bạn đã ghi ${data.summary.transactionCount} khoản thu và chi. Ảnh sẽ ẩn số tiền.` : `Trong tháng ${monthLabel(month)}, tổng thu là ${formatAnalyticsMoney(data.summary.totalIncome)}, tổng chi ${formatAnalyticsMoney(data.summary.totalExpense)} và chênh lệch thu – chi ${formatAnalyticsMoney(data.summary.netCashFlow)}.`}</p>
                <div className="wrapped-stat-grid"><div className="wrapped-stat"><span>Thu nhập</span><strong>{shareCardValues(data).income}</strong></div><div className="wrapped-stat"><span>Chi tiêu</span><strong>{shareCardValues(data).expense}</strong></div><div className="wrapped-stat"><span>Thu – chi</span><strong>{shareCardValues(data).net}</strong></div><div className="wrapped-stat"><span>Giao dịch thu/chi</span><strong>{data.summary.transactionCount}</strong></div></div>
                {data.categories.top.length > 0 && <div className="wrapped-category-list">{data.categories.top.slice(0, 3).map((item, index) => <div className="wrapped-category-row" key={item.categoryId}><strong>{index + 1}. <CategoryBadge category={{ name: item.category, type: "EXPENSE", icon: item.icon, color: item.color }} compact /></strong><strong>{item.percentage}%{privateMode ? "" : ` · ${formatAnalyticsMoney(item.amount)}`}</strong></div>)}</div>}
                <p>{data.peakDay ? `Ngày chi ghi nhận cao nhất: ${dateLabel(data.peakDay.date)} · ${data.peakDay.transactionCount} khoản${privateMode ? "" : ` · ${formatAnalyticsMoney(data.peakDay.amount)}`}.` : "Chưa ghi nhận khoản chi trong kỳ."}</p>
                <p>{privateMode ? privateInsight(data) : reportInsight(data)}</p>
                <p>{data.badges.some((badge) => badge.achieved) ? `Badge đạt: ${data.badges.filter((badge) => badge.achieved).slice(0, 3).map((badge) => badge.name).join(" · ")}.` : "Chưa có badge đạt điều kiện trong tháng này."}</p>
                <div className="wrapped-privacy-options" role="group" aria-label="Chọn mức riêng tư của ảnh"><label><input type="radio" name="wrapped-privacy" checked={privateMode} onChange={() => setPrivateMode(true)} />Ẩn số tiền</label><label><input type="radio" name="wrapped-privacy" checked={!privateMode} onChange={() => setPrivateMode(false)} />Hiện số tiền</label></div>
                <div className="wrapped-export-actions"><button type="button" className="button-primary button-secondary" disabled={exportBusy} onClick={() => void exportImage("download")}>{exportBusy ? "Đang tạo ảnh…" : "Tải ảnh PNG"}</button><button type="button" className="button-secondary" disabled={exportBusy} onClick={() => void exportImage("share")}>Chia sẻ</button></div>
                {exportStatus && <p className="wrapped-export-status" role="status">{exportStatus}</p>}
              </>}
            </div>
            <div className="wrapped-story-controls"><span>Dùng phím ← và → để chuyển thẻ · {step + 1}/8</span><div><button type="button" className="button-secondary" disabled={step === 0} onClick={() => setStep((value) => Math.max(0, value - 1))}>Trước</button><button type="button" className="button-primary button-secondary" disabled={step === 7} onClick={() => setStep((value) => Math.min(7, value + 1))}>{step === 7 ? "Đã tới cuối" : "Tiếp"}</button></div></div>
          </article>
        </> : null}
  </main>;
}
