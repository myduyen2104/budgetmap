"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { CategoryBadge } from "../../components/category";
import { MonthPicker } from "../../components/month-picker";
import { EmptyState, ErrorState, LoadingSkeleton, PageHeader } from "../../components/ui";
import { currentMonth } from "../../lib/movements";
import { AnalyticsTransactionDrawer } from "../../components/analytics-transaction-drawer";
import { CategoryDonut, DistributionItem, formatAnalyticsMoney, TrendChart, TrendPoint } from "../../components/analytics-charts";
import { SpendingDay, SpendingHeatmap } from "../../components/spending-heatmap";

type Range = {
  month: string;
  dayCount: number;
  daysInMonth: number;
  startDate: string;
  endDate: string | null;
  label: string;
  status: "complete" | "current" | "future";
  complete: boolean;
  future: boolean;
};
type CategoryChange = {
  categoryId: string;
  category: string;
  icon: string | null;
  color: string | null;
  archived: boolean;
  expenseA: string;
  expenseB: string;
  difference: string;
  differencePercentage: string | null;
  isNew: boolean;
  isNoLongerUsed: boolean;
  contributionPercentage: string | null;
};
type ComparisonData = {
  mode: "same_period" | "full_month";
  monthA: Range;
  monthB: Range;
  comparable: boolean;
  currentExpense: string;
  previousExpense: string;
  difference: string;
  differencePercentage: string | null;
  direction: "A_HIGHER" | "A_LOWER" | "EQUAL";
  transactionCountA: number;
  transactionCountB: number;
  contributionMeaningful: boolean;
  categories: CategoryChange[];
  topIncreasing: CategoryChange[];
  topDecreasing: CategoryChange[];
};
type HeatmapData = {
  month: string;
  daysInMonth: number;
  elapsedDays: number;
  periodStatus: "complete" | "current" | "future";
  totalExpense: string;
  averageDailyExpense: string;
  averageMethod: string;
  daysWithExpense: number;
  daysWithoutRecordedExpense: number;
  highestSpendingDay: SpendingDay | null;
  days: SpendingDay[];
};
type DistributionData = { month: string; totalExpense: string; items: DistributionItem[]; donutItems: DistributionItem[] };
type Wallet = { id: string; name: string; archivedAt: string | null };
type DrawerState = { title: string; categoryIds: string[]; periods: { id: "a" | "b"; label: string; fromDate: string; toDate: string }[] };

const previousMonth = (value: string) => {
  const [year, month] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 2, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
};

const monthLabel = (value: string) => `${value.slice(5)}/${value.slice(0, 4)}`;
const signedMoney = (value: string) => `${value.startsWith("-") ? "−" : "+"}${formatAnalyticsMoney(value.replace(/^-/, ""))}`;
const absMoney = (value: string) => formatAnalyticsMoney(value.replace(/^-/, ""));
const percentText = (value: string | null) => value === null ? "Chưa có kỳ đối chiếu để tính tỷ lệ" : `${value.startsWith("-") ? "−" : "+"}${value.replace(/^-/, "")}%`;
const differenceTone = (value: string) => Number(value) > 0 ? "is-increase" : Number(value) < 0 ? "is-decrease" : "";

export default function Analysis() {
  const initialMonth = currentMonth();
  const [monthA, setMonthA] = useState(initialMonth);
  const [monthB, setMonthB] = useState(previousMonth(initialMonth));
  const [mode, setMode] = useState<"same_period" | "full_month">("same_period");
  const [walletId, setWalletId] = useState("");
  const [trendMonths, setTrendMonths] = useState<3 | 6 | 12>(6);
  const [monthSelectionReady, setMonthSelectionReady] = useState(false);
  const [comparison, setComparison] = useState<ComparisonData | null>(null);
  const [trend, setTrend] = useState<TrendPoint[]>([]);
  const [heatmap, setHeatmap] = useState<HeatmapData | null>(null);
  const [distribution, setDistribution] = useState<DistributionData | null>(null);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState<Record<string, boolean>>({});
  const [drawer, setDrawer] = useState<DrawerState | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const requestedA = query.get("month");
    const requestedB = query.get("monthB");
    const requestedMode = query.get("mode");
    if (requestedA && /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedA)) {
      setMonthA(requestedA);
      setMonthB(requestedB && /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedB) ? requestedB : previousMonth(requestedA));
    }
    if (requestedMode === "full_month" || requestedMode === "same_period") setMode(requestedMode);
    setWalletId(query.get("walletId") ?? "");
    setMonthSelectionReady(true);
  }, []);

  const load = useCallback(async () => {
    const request = ++requestId.current;
    setLoading({ comparison: true, trend: true, heatmap: true, distribution: true });
    setErrors({});
    const query = new URLSearchParams({ monthA, monthB, mode });
    const monthQuery = new URLSearchParams({ month: monthA });
    const trendQuery = new URLSearchParams({ months: String(trendMonths) });
    if (walletId) {
      query.set("walletId", walletId);
      monthQuery.set("walletId", walletId);
      trendQuery.set("walletId", walletId);
    }
    const requests = await Promise.allSettled([
      api<ComparisonData>(`/analytics/comparison?${query}`),
      api<{ items: TrendPoint[] }>(`/analytics/trends?${trendQuery}`),
      api<HeatmapData>(`/analytics/daily-spending?${monthQuery}`),
      api<DistributionData>(`/analytics/category-distribution?${monthQuery}`),
    ]);
    if (request !== requestId.current) return;
    const [comparisonResult, trendResult, heatmapResult, distributionResult] = requests;
    if (comparisonResult.status === "fulfilled") setComparison(comparisonResult.value);
    else setErrors((current) => ({ ...current, comparison: "Không tải được dữ liệu so sánh. Vui lòng thử lại." }));
    if (trendResult.status === "fulfilled") setTrend(trendResult.value.items);
    else setErrors((current) => ({ ...current, trend: "Không tải được xu hướng tài chính." }));
    if (heatmapResult.status === "fulfilled") setHeatmap(heatmapResult.value);
    else setErrors((current) => ({ ...current, heatmap: "Không tải được lịch chi tiêu." }));
    if (distributionResult.status === "fulfilled") setDistribution(distributionResult.value);
    else setErrors((current) => ({ ...current, distribution: "Không tải được cơ cấu chi tiêu." }));
    setLoading({ comparison: false, trend: false, heatmap: false, distribution: false });
  }, [monthA, monthB, mode, walletId, trendMonths]);

  useEffect(() => {
    if (!monthSelectionReady) return;
    const query = new URLSearchParams(window.location.search);
    query.set("month", monthA);
    query.set("monthB", monthB);
    query.set("mode", mode);
    if (walletId) query.set("walletId", walletId); else query.delete("walletId");
    window.history.replaceState(null, "", `${window.location.pathname}?${query.toString()}`);
    void api<{ items: Wallet[] }>("/wallets?includeArchived=true").then((data) => setWallets(data.items)).catch(() => setWallets([]));
    void load();
    return () => { requestId.current++; };
  }, [load, monthSelectionReady, monthA, monthB, mode, walletId]);

  useEffect(() => {
    if (!monthSelectionReady) return;
    const refresh = () => { if (!document.hidden) void load(); };
    window.addEventListener("focus", refresh);
    window.addEventListener("budgetmap-transactions-updated", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("budgetmap-transactions-updated", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load, monthSelectionReady]);

  const comparisonPeriods = (data: ComparisonData) => {
    if (!data.monthA.endDate || !data.monthB.endDate) return [];
    return [
      { id: "a" as const, label: `${monthLabel(data.monthA.month)} · ${data.monthA.label}`, fromDate: data.monthA.startDate, toDate: data.monthA.endDate },
      { id: "b" as const, label: `${monthLabel(data.monthB.month)} · ${data.monthB.label}`, fromDate: data.monthB.startDate, toDate: data.monthB.endDate },
    ];
  };

  const openCategoryComparison = (row: CategoryChange) => {
    if (!comparison) return;
    const periods = comparisonPeriods(comparison);
    if (periods.length) setDrawer({ title: row.category, categoryIds: [row.categoryId], periods });
  };

  const openDaily = (date: string) => setDrawer({
    title: `Chi tiêu ${new Intl.DateTimeFormat("vi-VN", { day: "numeric", month: "long" }).format(new Date(`${date}T00:00:00`))}`,
    categoryIds: [],
    periods: [{ id: "a", label: date, fromDate: date, toDate: date }],
  });

  const openDistributionCategory = (item: DistributionItem) => {
    if (!heatmap || !distribution || heatmap.month !== distribution.month || heatmap.elapsedDays === 0) return;
    const endDay = heatmap.periodStatus === "complete" ? heatmap.daysInMonth : heatmap.elapsedDays;
    const endDate = `${distribution.month}-${String(endDay).padStart(2, "0")}`;
    setDrawer({
      title: item.category,
      categoryIds: item.categoryIds,
      periods: [{ id: "a", label: `${monthLabel(distribution.month)} · 01–${String(endDay).padStart(2, "0")}`, fromDate: `${distribution.month}-01`, toDate: endDate }],
    });
  };

  const swapPeriods = () => { setMonthA(monthB); setMonthB(monthA); };
  const currentSummary = comparison;
  const signedDifference = currentSummary?.difference ?? "0.00";
  const diffPositive = signedDifference.startsWith("-") ? false : !/^0(?:\.00)?$/.test(signedDifference);
  const diffNegative = signedDifference.startsWith("-") && !/^-0(?:\.00)?$/.test(signedDifference);
  const comparisonMonthA = comparison ? monthLabel(comparison.monthA.month) : monthLabel(monthA);
  const comparisonMonthB = comparison ? monthLabel(comparison.monthB.month) : monthLabel(monthB);
  const hasSpendingRecordsInBothPeriods = Boolean(comparison && comparison.transactionCountA > 0 && comparison.transactionCountB > 0);
  const isRefreshing = Object.values(loading).some(Boolean) && Boolean(comparison || trend.length || heatmap || distribution);
  const differenceLabel = !comparison?.comparable
    ? "Một kỳ chưa bắt đầu; chưa có dữ liệu thực tế để so sánh."
    : !hasSpendingRecordsInBothPeriods
      ? comparison.transactionCountA === 0 && comparison.transactionCountB === 0
        ? "Chưa có khoản chi được ghi nhận trong hai kỳ; chưa đủ dữ liệu để so sánh."
        : `Chưa có khoản chi được ghi nhận ở kỳ ${comparison.transactionCountA === 0 ? comparisonMonthA : comparisonMonthB}; chưa đủ dữ liệu để kết luận xu hướng.`
    : diffPositive
      ? `Kỳ ${comparisonMonthA} chi nhiều hơn kỳ ${comparisonMonthB}: ${absMoney(signedDifference)} (${percentText(comparison.differencePercentage)}).`
      : diffNegative
        ? `Kỳ ${comparisonMonthA} chi ít hơn kỳ ${comparisonMonthB}: ${absMoney(signedDifference)} (${percentText(comparison.differencePercentage)}).`
        : `Kỳ ${comparisonMonthA} và ${comparisonMonthB} có tổng chi bằng nhau.`;

  return <main className="analysis-page analytics-page">
    <PageHeader
      title="Phân tích tài chính"
      description="Hiểu khoản nào làm thay đổi chi tiêu và xem dòng tiền theo thời gian."
      actions={<a className="button-primary analytics-wrapped-entry" href={`/wrapped?month=${monthA}`}>Xem tổng kết tháng <span aria-hidden="true">→</span></a>}
    />

    <section className="card analytics-filter-card" aria-label="Bộ lọc phân tích">
      <div className="analytics-filter-grid">
        <div className="analytics-filter-item"><span className="eyebrow">KỲ ĐANG XEM</span><MonthPicker value={monthA} aria-label={`Kỳ đang xem: Tháng ${Number(monthA.slice(5))} ${monthA.slice(0, 4)}`} onChange={(value) => { setMonthA(value); if (value === monthB) setMonthB(previousMonth(value)); }} /></div>
        <button type="button" className="button-secondary analytics-swap-button" onClick={swapPeriods} aria-label="Đổi thứ tự hai kỳ">⇄</button>
        <div className="analytics-filter-item"><span className="eyebrow">KỲ ĐỐI CHIẾU</span><MonthPicker value={monthB} aria-label={`Kỳ đối chiếu: Tháng ${Number(monthB.slice(5))} ${monthB.slice(0, 4)}`} onChange={(value) => { setMonthB(value); if (value === monthA) setMonthA(previousMonth(value)); }} /></div>
        <fieldset className="analytics-mode-field"><legend className="eyebrow">PHẠM VI SO SÁNH</legend><div className="analytics-mode-options">
          <button type="button" className={`button-secondary${mode === "same_period" ? " is-selected" : ""}`} aria-pressed={mode === "same_period"} onClick={() => setMode("same_period")}>Cùng kỳ</button>
          <button type="button" className={`button-secondary${mode === "full_month" ? " is-selected" : ""}`} aria-pressed={mode === "full_month"} onClick={() => setMode("full_month")}>Toàn tháng</button>
        </div></fieldset>
        <label className="analytics-wallet-filter">Lọc theo ví<select value={walletId} onChange={(event) => setWalletId(event.target.value)}><option value="">Tất cả ví</option>{wallets.map((wallet) => <option value={wallet.id} key={wallet.id}>{wallet.name}{wallet.archivedAt ? " · đã lưu trữ" : ""}</option>)}</select></label>
      </div>
      <p className="analytics-filter-note">{mode === "same_period" ? "So sánh cùng số ngày đã qua; hai tháng lịch sử dùng cùng số ngày đầu tháng." : "Tháng đã kết thúc dùng toàn tháng. Tháng hiện tại chỉ dùng giao dịch đã ghi nhận đến hôm nay."}</p>
    </section>

    {isRefreshing && <p className="analytics-refresh-status" role="status">Đang cập nhật phân tích theo bộ lọc mới…</p>}

    <section className="card analytics-comparison-card" aria-labelledby="analytics-comparison-title" aria-busy={loading.comparison}>
      <div className="section-heading"><div><h2 id="analytics-comparison-title">So sánh chi tiêu</h2><p className="muted">Đặt hai kỳ cạnh nhau, kèm khoảng ngày được tính thực tế.</p></div></div>
      {loading.comparison && !comparison ? <LoadingSkeleton label="Đang tính các kỳ so sánh…" />
        : errors.comparison ? <ErrorState message={errors.comparison} onRetry={() => void load()} />
          : comparison ? <>
            {!comparison.comparable && <p className="analytics-incomplete-note" role="status">Một kỳ nằm trong tương lai nên chưa thể kết luận mức tăng hoặc giảm.</p>}
            {(comparison.monthA.status === "current" || comparison.monthB.status === "current") && comparison.mode === "full_month" && <p className="analytics-incomplete-note" role="status">Tháng hiện tại chưa hoàn tất; số liệu của tháng này mới tính đến {comparison.monthA.status === "current" ? comparison.monthA.endDate : comparison.monthB.endDate}.</p>}
            <div className="analytics-period-summary">
              <article><span>{comparisonMonthA} · {comparison.monthA.label}</span><strong>{formatAnalyticsMoney(comparison.currentExpense)}</strong><small>{comparison.transactionCountA} khoản chi</small></article>
              <span className="analytics-versus" aria-hidden="true">↔</span>
              <article><span>{comparisonMonthB} · {comparison.monthB.label}</span><strong>{formatAnalyticsMoney(comparison.previousExpense)}</strong><small>{comparison.transactionCountB} khoản chi</small></article>
            </div>
            <p className="analytics-difference-copy" aria-live="polite">
              {comparison.comparable && hasSpendingRecordsInBothPeriods && (diffPositive || diffNegative) ? <>
                Kỳ {comparisonMonthA} chi {diffPositive ? "nhiều" : "ít"} hơn kỳ {comparisonMonthB}: <strong className={diffPositive ? "is-increase" : "is-decrease"}>{absMoney(signedDifference)} ({percentText(comparison.differencePercentage)})</strong>.
              </> : differenceLabel}
            </p>
            {comparison.differencePercentage === null && comparison.comparable && comparison.direction !== "EQUAL" && <p className="muted">Kỳ đối chiếu bằng 0; phần trăm thay đổi không xác định.</p>}
            <p className="analytics-neutral-note">Chênh lệch là thông tin về số liệu ghi nhận, không tự kết luận rằng tăng hoặc giảm là tốt hay xấu.</p>
            {hasSpendingRecordsInBothPeriods && (comparison.topIncreasing.length > 0 || comparison.topDecreasing.length > 0) && <div className="analytics-movers-grid">
              <section><h3>Danh mục tăng nhiều nhất</h3>{comparison.topIncreasing.length ? comparison.topIncreasing.map((item) => <button type="button" className="button-secondary analytics-mover-row" key={item.categoryId} onClick={() => openCategoryComparison(item)}><span>{item.category}{item.archived ? " · đã lưu trữ" : ""}</span><strong className={differenceTone(item.difference)}>{signedMoney(item.difference)}</strong>{comparison.contributionMeaningful && item.contributionPercentage !== null && <small>{item.contributionPercentage}% mức chênh lệch tổng</small>}</button>) : <p className="muted">Không có danh mục tăng.</p>}</section>
              <section><h3>Danh mục giảm nhiều nhất</h3>{comparison.topDecreasing.length ? comparison.topDecreasing.map((item) => <button type="button" className="button-secondary analytics-mover-row" key={item.categoryId} onClick={() => openCategoryComparison(item)}><span>{item.category}{item.archived ? " · đã lưu trữ" : ""}</span><strong className={differenceTone(item.difference)}>{signedMoney(item.difference)}</strong>{comparison.contributionMeaningful && item.contributionPercentage !== null && <small>{item.contributionPercentage}% mức chênh lệch tổng</small>}</button>) : <p className="muted">Không có danh mục giảm.</p>}</section>
            </div>}
            <section className="analytics-category-comparison" aria-labelledby="analytics-category-title">
              <div className="section-heading"><div><h3 id="analytics-category-title">Chi tiết theo danh mục</h3><p className="muted">Chọn một danh mục để xem giao dịch ở cả hai kỳ.</p></div><span>{comparison.categories.length} danh mục</span></div>
              {!hasSpendingRecordsInBothPeriods ? <EmptyState title="Chưa đủ dữ liệu để so sánh danh mục" description="Cần có khoản chi được ghi nhận ở cả hai kỳ để xác định danh mục tăng hoặc giảm." /> : comparison.categories.length === 0 ? <EmptyState title="Chưa có khoản chi để so sánh" description="Khi có giao dịch chi được ghi nhận ở một trong hai kỳ, danh mục sẽ xuất hiện tại đây." /> : <div className="analytics-category-list">
                {comparison.categories.map((item) => <button type="button" className="button-secondary analytics-category-row" key={item.categoryId} onClick={() => openCategoryComparison(item)}>
                  <span className="analytics-category-name"><CategoryBadge category={{ name: item.category, type: "EXPENSE", icon: item.icon, color: item.color }} compact />{item.archived && <small>Đã lưu trữ</small>}</span>
                  <span><small>{comparisonMonthA}</small><strong>{formatAnalyticsMoney(item.expenseA)}</strong></span>
                  <span><small>{comparisonMonthB}</small><strong>{formatAnalyticsMoney(item.expenseB)}</strong></span>
                  <span className="analytics-category-difference"><small>Chênh lệch A − B</small><strong className={differenceTone(item.difference)}>{signedMoney(item.difference)}</strong>{item.differencePercentage !== null && <small>{percentText(item.differencePercentage)}</small>}</span>
                </button>)}
              </div>}
            </section>
          </> : null}
    </section>

    <section className="card analytics-trend-card" aria-labelledby="analytics-trend-title" aria-busy={loading.trend}>
      <div className="section-heading"><div><h2 id="analytics-trend-title">Xu hướng tài chính</h2><p className="muted">Thu nhập, chi tiêu và chênh lệch thu – chi, không bao gồm chuyển ví.</p></div></div>
      {loading.trend && !trend.length ? <LoadingSkeleton label="Đang tải xu hướng…" />
        : errors.trend ? <ErrorState message={errors.trend} onRetry={() => void load()} />
          : <TrendChart data={trend} months={trendMonths} onMonthsChange={setTrendMonths} />}
    </section>

    <div className="analytics-visual-grid">
      <section className="card analytics-heatmap-card" aria-labelledby="analytics-heatmap-title" aria-busy={loading.heatmap}>
        <div className="section-heading"><div><h2 id="analytics-heatmap-title">Lịch chi tiêu · {monthLabel(heatmap?.month ?? monthA)}</h2><p className="muted">Chọn một ngày để xem các khoản chi đã ghi nhận.</p></div></div>
        {loading.heatmap && !heatmap ? <LoadingSkeleton label="Đang tải lịch chi tiêu…" />
          : errors.heatmap ? <ErrorState message={errors.heatmap} onRetry={() => void load()} />
            : heatmap ? <SpendingHeatmap month={heatmap.month} daysInMonth={heatmap.daysInMonth} elapsedDays={heatmap.elapsedDays} averageDailyExpense={heatmap.averageDailyExpense} days={heatmap.days} highestSpendingDay={heatmap.highestSpendingDay} onSelectDate={openDaily} /> : null}
      </section>
      <section className="card analytics-distribution-card" aria-labelledby="analytics-distribution-title" aria-busy={loading.distribution}>
        <div className="section-heading"><div><h2 id="analytics-distribution-title">Cơ cấu chi tiêu</h2><p className="muted">Tỷ trọng trong tổng chi {distribution ? `tháng ${monthLabel(distribution.month)}` : "của kỳ đang xem"}.</p></div></div>
        {loading.distribution && !distribution ? <LoadingSkeleton label="Đang tính cơ cấu…" />
          : errors.distribution ? <ErrorState message={errors.distribution} onRetry={() => void load()} />
            : distribution ? <CategoryDonut items={distribution.items} donutItems={distribution.donutItems} total={distribution.totalExpense} onSelect={openDistributionCategory} /> : null}
      </section>
    </div>

    {drawer && <AnalyticsTransactionDrawer title={drawer.title} categoryIds={drawer.categoryIds} walletId={walletId} periods={drawer.periods} onClose={() => setDrawer(null)} />}
  </main>;
}
