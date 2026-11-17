"use client";

import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { MonthPicker } from "../../components/month-picker";
import { ErrorState, LoadingSkeleton, PageHeader } from "../../components/ui";
import { currentMonth } from "../../lib/movements";

type MapData = { month:string; daysInMonth:number; elapsedDays:number; remainingDays:number; actualIncome:string; actualExpense:string; projectedExpense:string; budgetedIncome:string; projectedCashFlow:string; remainingCashFlow:string; walletTotal:string; dailyExpensePace:string; hasPlan:boolean; transactionCount:number; overspendPercentage:number|null; plannedSaving:string; transactions:{id:string;type:string;amount:string;date:string;description:string|null;category:string}[] };
type Simulation = { purchaseAmount:string; projectedCashBefore:string; projectedCashAfter:string; plannedSaving:string; goalDelayDays:number|null };
const money=(v:string|number)=>{const [n,d]=String(v).split(".");return `${n.replace(/\B(?=(\d{3})+(?!\d))/g,".")}${d&&d!=="00"?`,${d}`:""}`;};
const dateLabel=(v:string)=>new Intl.DateTimeFormat("vi-VN",{day:"numeric",month:"short"}).format(new Date(`${v}T00:00:00`));

export default function FinancialMap(){
 const [month,setMonth]=useState(currentMonth),[data,setData]=useState<MapData|null>(null),[amount,setAmount]=useState("15000000"),[simulation,setSimulation]=useState<Simulation|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(""),[simError,setSimError]=useState("");
 const load=()=>{setLoading(true);setError("");api<MapData>(`/financial-map?month=${month}`).then(setData).catch(()=>setError("Không thể tải bản đồ tài chính.")).finally(()=>setLoading(false));};
 useEffect(load,[month]);
 const runSimulation=async()=>{setSimError("");setSimulation(null);try{setSimulation(await api<Simulation>("/financial-map/simulate",{method:"POST",body:JSON.stringify({month,amount})}));}catch{setSimError("Nhập số tiền hợp lệ để xem mô phỏng.");}};
 if(loading&&!data)return <main><LoadingSkeleton label="Đang dựng bản đồ tài chính…"/></main>;
 if(error||!data)return <main><ErrorState message={error||"Không có dữ liệu."} onRetry={load}/></main>;
 const hasPlannedMoney=Number(data.budgetedIncome)>0;
 const hasReliableForecast=data.hasPlan&&data.transactionCount>0&&hasPlannedMoney&&data.overspendPercentage!==null;
 const forecastState=!hasReliableForecast?"is-unknown":data.overspendPercentage!>0?"is-risk":"is-safe";
 const forecastTitle=!data.hasPlan
  ? data.transactionCount===0?"Chưa có kế hoạch hoặc giao dịch thu chi trong tháng này.":"Chưa có kế hoạch ngân sách cho tháng này."
  :data.transactionCount===0?"Đã có kế hoạch, chưa có giao dịch thu chi để dự báo."
  :!hasPlannedMoney?"Kế hoạch chưa có khoản tiền dự kiến để so sánh."
  :data.overspendPercentage!==null&&data.overspendPercentage>0?`Theo nhịp hiện tại, chi tiêu có thể vượt số tiền dự kiến sẵn có ${data.overspendPercentage}%.`
  :"Theo dữ liệu đã ghi, chi tiêu dự kiến đang trong số tiền kế hoạch.";
 const forecastGuidance=!data.hasPlan
  ?"Hãy lập kế hoạch tháng để có cơ sở so sánh. Thu nhập đã ghi vẫn được hiển thị riêng, không được xem là ngân sách đã lập."
  :data.transactionCount===0?"Ghi nhận các khoản thu hoặc chi để dự báo dựa trên dữ liệu thực tế. Hiện chưa thể kết luận tình hình ngân sách."
  :!hasPlannedMoney?"Hãy nhập thu nhập dự kiến hoặc tiền chuyển tiếp trong kế hoạch để có cơ sở so sánh."
  :`Ước tính dựa trên ${data.elapsedDays} ngày đã qua và mức chi trung bình ${money(data.dailyExpensePace)} mỗi ngày.`;
 return <main className="financial-map-page">
  <PageHeader title="Bản đồ tài chính" description="Nhìn trước dòng tiền cuối tháng và xem một quyết định hôm nay ảnh hưởng kế hoạch ra sao."/>
  <div className="financial-map-toolbar"><span className="eyebrow">KỲ THEO DÕI</span><MonthPicker value={month} onChange={setMonth}/></div>
  <section className={`financial-forecast card ${forecastState}`} aria-live="polite">
   <div><p className="eyebrow">DỰ BÁO CUỐI THÁNG</p><h2>{forecastTitle}</h2><p>{forecastGuidance}</p>{!data.hasPlan&&<p><a href={`/plans/${data.month.slice(0,4)}/${Number(data.month.slice(5))}`}>Mở kế hoạch tháng</a> · <a href="/transactions">Ghi giao dịch</a></p>}</div>
   <div className="forecast-number"><span>Chi tiêu dự kiến</span><strong>{money(data.projectedExpense)}</strong><small>{data.hasPlan?"Tiền dự kiến sẵn có":"Thu nhập đã ghi"} {money(data.budgetedIncome)}</small></div>
  </section>
  <section className="financial-map-metrics"><article className="card"><span>Số dư các ví</span><strong>{money(data.walletTotal)}</strong></article><article className="card"><span>Dòng tiền dự kiến</span><strong className={Number(data.projectedCashFlow)<0?"expense":"income"}>{money(data.projectedCashFlow)}</strong></article><article className="card"><span>Dòng tiền đã ghi nhận</span><strong className={Number(data.remainingCashFlow)<0?"expense":"income"}>{money(data.remainingCashFlow)}</strong></article></section>
  <section className="card financial-timeline"><div className="section-heading"><div><h2>Dòng thời gian tháng {month}</h2><p className="muted">Các khoản thu chi đã ghi nhận theo ngày</p></div><a href="/transactions">Ghi giao dịch</a></div>
   {data.transactions.length===0?<p className="muted">Chưa có giao dịch trong tháng. Thêm giao dịch để bản đồ dự báo chính xác hơn.</p>:<ol>{data.transactions.map(t=><li key={t.id}><span className={`timeline-dot ${t.type=== "INCOME"?"income":"expense"}`}/><time>{dateLabel(t.date)}</time><span className="timeline-description">{t.description||t.category}</span><strong className={t.type==="INCOME"?"income":"expense"}>{t.type==="INCOME"?"+":"−"}{money(t.amount)}</strong></li>)}</ol>}
  </section>
  <section className="card what-if-card"><div><p className="eyebrow">WHAT IF?</p><h2>Một khoản mua lớn sẽ thay đổi kế hoạch thế nào?</h2><p className="muted">Thử số tiền dự định chi để xem dòng tiền cuối tháng và khoản tiết kiệm đã lên kế hoạch còn lại.</p><label htmlFor="what-if-amount">Số tiền dự định mua</label><div className="what-if-controls"><input id="what-if-amount" inputMode="numeric" value={amount} onChange={e=>setAmount(e.target.value.replace(/[^0-9]/g,""))}/><button type="button" onClick={runSimulation}>Mô phỏng</button></div>{simError&&<p role="alert" className="expense">{simError}</p>}</div>
   {simulation&&<div className="simulation-result" aria-live="polite"><span>Sau khoản mua {money(simulation.purchaseAmount)}</span><strong>{money(simulation.projectedCashAfter)}</strong><small>Dòng tiền dự kiến còn lại · trước đó {money(simulation.projectedCashBefore)}</small>{Number(simulation.plannedSaving)<=0?<p>Tháng này chưa có khoản tiết kiệm dự kiến để tính thời gian hoàn thành.</p>:simulation.goalDelayDays===null?<p>Chưa đủ dữ liệu để ước tính ảnh hưởng đến khoản tiết kiệm đã lên kế hoạch.</p>:simulation.goalDelayDays===0?<p>Khoản mua này chưa làm hụt khoản tiết kiệm dự kiến tháng này.</p>:<p>Khoản tiết kiệm đã lên kế hoạch có thể cần thêm khoảng <b>{simulation.goalDelayDays} ngày</b> chi tiêu hiện tại để bù phần thiếu.</p>}<div className="goal-route"><span>Hiện tại</span><i/><b>Khoản tiết kiệm dự kiến</b></div></div>}
  </section>
 </main>;
}
