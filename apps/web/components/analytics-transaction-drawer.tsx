"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { ErrorState, LoadingSkeleton } from "./ui";
import { formatAnalyticsMoney } from "./analytics-charts";

type Period = { id: "a" | "b"; label: string; fromDate: string; toDate: string };
type Row = { id: string; date: string; amount: string; note: string | null; wallet: string; category: string; archivedCategory: boolean };
type PageData = { items: Row[]; page: number; pageSize: number; total: number };

function formattedDate(value: string) {
  return new Intl.DateTimeFormat("vi-VN", { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${value}T00:00:00`));
}

export function AnalyticsTransactionDrawer({
  title,
  categoryIds,
  walletId,
  periods,
  onClose,
}: {
  title: string;
  categoryIds: string[];
  walletId: string;
  periods: Period[];
  onClose: () => void;
}) {
  const [results, setResults] = useState<Record<string, PageData | null>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const closeButton = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  const load = async (period: Period, page = 1) => {
    setBusy((current) => ({ ...current, [period.id]: true }));
    setErrors((current) => ({ ...current, [period.id]: "" }));
    const query = new URLSearchParams({ fromDate: period.fromDate, toDate: period.toDate, page: String(page), pageSize: "20" });
    if (categoryIds.length) query.set("categoryIds", categoryIds.join(","));
    if (walletId) query.set("walletId", walletId);
    try {
      const data = await api<PageData>(`/analytics/transactions?${query}`);
      setResults((current) => ({ ...current, [period.id]: data }));
    } catch {
      setErrors((current) => ({ ...current, [period.id]: "Không tải được giao dịch. Hãy thử lại." }));
    } finally {
      setBusy((current) => ({ ...current, [period.id]: false }));
    }
  };

  useEffect(() => {
    void Promise.all(periods.map((period) => load(period)));
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButton.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
      if (event.key === "Tab" && dialog.current) {
        const focusable = [...dialog.current.querySelectorAll<HTMLElement>("button:not(:disabled), a[href]")];
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previousFocus.current?.focus();
    };
    // The open drawer's period and filters are immutable for its lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div className="analytics-drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="analytics-transaction-drawer" role="dialog" aria-modal="true" aria-labelledby="analytics-drawer-title" ref={dialog}>
      <header className="analytics-drawer-header">
        <div><p className="eyebrow">GIAO DỊCH THUỘC DỮ LIỆU ĐÃ CHỌN</p><h2 id="analytics-drawer-title">{title}</h2></div>
        <button type="button" className="analytics-drawer-close" onClick={onClose} ref={closeButton} aria-label="Đóng chi tiết giao dịch">×</button>
      </header>
      <div className="analytics-drawer-periods">
        {periods.map((period) => {
          const data = results[period.id];
          const error = errors[period.id];
          const loading = busy[period.id];
          const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
          return <section className="analytics-drawer-period" key={period.id} aria-label={`Giao dịch ${period.label}`}>
            <div className="analytics-drawer-period-heading"><h3>{period.label}</h3>{data && <span>{data.total} khoản</span>}</div>
            {loading && !data ? <LoadingSkeleton label="Đang tải giao dịch…" />
              : error ? <ErrorState message={error} onRetry={() => void load(period, data?.page ?? 1)} />
                : data?.items.length ? <>
                  <ul className="analytics-drilldown-list">
                    {data.items.map((row) => <li key={row.id}>
                      <div className="analytics-drilldown-copy"><strong>{row.category}{row.archivedCategory ? " · đã lưu trữ" : ""}</strong><span>{formattedDate(row.date)} · {row.wallet}</span><small>{row.note || "Không có ghi chú"}</small></div>
                      <strong className="analytics-drilldown-amount">{formatAnalyticsMoney(row.amount)}</strong>
                      <a className="analytics-drilldown-link" href={`/transactions?month=${row.date.slice(0, 7)}&transactionId=${encodeURIComponent(row.id)}`}>Mở giao dịch</a>
                    </li>)}
                  </ul>
                  <div className="analytics-drawer-pagination" aria-label={`Phân trang ${period.label}`}>
                    <button type="button" className="button-secondary" disabled={data.page <= 1 || loading} onClick={() => void load(period, data.page - 1)}>Trước</button>
                    <span>Trang {data.page}/{pageCount}</span>
                    <button type="button" className="button-secondary" disabled={data.page >= pageCount || loading} onClick={() => void load(period, data.page + 1)}>Tiếp</button>
                  </div>
                </> : <p className="analytics-empty-inline">Không có giao dịch chi được ghi nhận trong kỳ này.</p>}
          </section>;
        })}
      </div>
    </section>
  </div>;
}
