'use client';
import { useRef, useState, type FormEvent } from 'react';
import { WorkerPayFields } from './worker-pay-fields';
import { balanceLabel, localToday, settlementMoney as money, type WorkerStatement } from '@/lib/worker-settlement';

const hrDate=(date:string)=>date.split('-').reverse().join('.');
const requestId=()=>`payment-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export function WorkerSettlement({initial}:{initial:WorkerStatement}) {
  const [data,setData]=useState(initial),[from,setFrom]=useState(initial.from),[to,setTo]=useState(initial.to);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState('');
  const [voidId,setVoidId]=useState('');
  const pending=useRef(false), paymentRequest=useRef(requestId());
  const endpoint=`/api/workers/${data.worker.id}/settlement`;
  async function refresh(nextFrom=from,nextTo=to) {
    const response=await fetch(`${endpoint}?${new URLSearchParams({from:nextFrom,to:nextTo})}`,{cache:'no-store'});
    const result=await response.json();
    if(!response.ok) throw new Error(result.error||"Calculation is not available.");
    setData(result);
  }
  async function run(task:()=>Promise<void>) {
    if(pending.current) return;
    pending.current=true;setBusy(true);setError('');setSuccess('');
    try { await task(); } catch(e) { setError(e instanceof Error?e.message:"Try again."); }
    finally {pending.current=false;setBusy(false);}
  }
  async function mutate(input:Record<string,unknown>) {
    const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
    const result=await response.json(); if(!response.ok) throw new Error(result.error||"Save failed.");
  }
  function submitPayment(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();const form=event.currentTarget;const fields=Object.fromEntries(new FormData(form));
    void run(async()=>{
      await mutate({...fields,action:'payment',request_id:paymentRequest.current});
      paymentRequest.current=requestId(); form.reset();setSuccess("The payment has been saved.");await refresh();
    });
  }
  return <div className="space-y-5">
    <div className="card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="small">Work and payments per worker</p>
        <h2 className="section-title">{data.worker.name}</h2><p className="section-subtitle">{data.worker.is_active?"Active worker":"Archived worker"}· All payments include advances.</p></div>
        <a href={`${endpoint}?${new URLSearchParams({from:data.from,to:data.to,format:'pdf'})}`} className="button" download>Download the PDF</a></div>
      <form className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={e=>{e.preventDefault();void run(()=>refresh());}}>
        <label className="field"><span>From (empty = from the beginning)</span><input type="date" value={from} onChange={e=>setFrom(e.target.value)} max={to} /></label>
        <label className="field"><span>Do</span><input type="date" value={to} onChange={e=>setTo(e.target.value)} min={from} required /></label>
        <button type="submit" disabled={busy}>Show period</button>
      </form>
      <div className="flex flex-wrap gap-2"><button className="secondary" disabled={busy} onClick={()=>{setFrom('');setTo(localToday());void run(()=>refresh('',localToday()));}}>All records</button>
        <button className="secondary" disabled={busy} onClick={()=>{const start=localToday().slice(0,7)+'-01';setFrom(start);setTo(localToday());void run(()=>refresh(start,localToday()));}}>This month</button></div>
    </div>
    {error?<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</p>:null}
    {success?<p role="status" className="rounded-xl bg-emerald-50 p-4 text-emerald-800">{success}</p>:null}
    <div className="grid gap-3 sm:grid-cols-3">
      <article className="stat-card"><p className="stat-label">Earned in the period</p><p className="stat-value">{money(data.earnedCents)}</p><p className="small">{data.workDays}days · {data.totalHours.toLocaleString('en-GB')} h</p></article>
      <article className="stat-card"><p className="stat-label">Paid in period</p><p className="stat-value">{money(data.paidCents)}</p><p className="small">Payments and advances</p></article>
      <article className="stat-card"><p className="stat-label">{balanceLabel(data.balanceCents)}</p><p className="stat-value">{money(Math.abs(data.balanceCents))}</p><p className="small">Condition on {hrDate(data.to)}</p></article>
    </div>
    <div className="card"><p className="small">Transferred before the period: <strong>{money(data.openingCents)}</strong>. A positive balance is owed to the worker. A negative balance indicates an advance.</p></div>
    <form className="form-shell" onSubmit={submitPayment}>
      <h3 className="section-title">Record a payment</h3><p className="section-subtitle">Enter the actual date when you gave the worker the money.</p>
      <fieldset disabled={busy} className="space-y-4">
        <div className="form-grid"><label className="field"><span>Amount (EUR)</span><input name="amount" type="number" inputMode="decimal" min="0.01" step="0.01" required placeholder="0,00" /></label>
          <label className="field"><span>Date of payment</span><input name="payment_date" type="date" required max={localToday()} defaultValue={localToday()} /></label>
          <label className="field"><span>Type</span><select name="kind"><option value="payment">Payment for work</option><option value="advance">Advance payment</option></select></label>
          <label className="field"><span>Note (optional)</span><input name="note" maxLength={500} placeholder="For example cash, payment on account" /></label></div>
        <button type="submit">{busy?"Saving…":"Save payment"}</button>
      </fieldset>
    </form>
    <article className="card space-y-4"><h3 className="section-title">Work and payments per day</h3>
      {data.entries.length===0?<p className="small">No work or payments in the selected period.</p>:data.entries.map(entry=><div key={entry.id} className="rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><strong>{hrDate(entry.date)} · {entry.description}</strong><span className="text-sm font-semibold">{entry.kind==='work'?`+ ${money(entry.earnedCents)}`:`Paid ${money(entry.paidCents)}`}</span></div>
        {entry.kind==='work'?<><p className="small">{entry.hours.toLocaleString('en-GB')} h · {money(Math.round(Number(entry.rate!.rate)*100))} / {entry.rate!.pay_basis==='hourly'?"hour":entry.rate!.daily_mode==='full'?"day":`${entry.rate!.daily_hours} h, razmjerno`}</p>
          {entry.logs.map(log=><div key={log.id} className="small break-words"><strong>{log.project_name}</strong> · {log.start_time&&log.end_time?`${log.start_time.slice(0,5)} – ${log.end_time.slice(0,5)}${log.end_time<log.start_time?' (+1 day)':''} ·`:''}{Number(log.hours).toLocaleString('en-GB')} h{log.note?` · ${log.note}`:''}</div>)}</>:<p className="small break-words">{entry.payment?.note||"No note"}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3"><p className="small">Balance after entry: <strong>{money(entry.balanceCents)}</strong></p>
          {entry.payment?<button type="button" className="secondary" disabled={busy} onClick={()=>setVoidId(voidId===entry.id?'':entry.id)}>Cancel payment</button>:null}</div>
        {voidId===entry.id?<form className="space-y-3" onSubmit={e=>{e.preventDefault();const reason=String(new FormData(e.currentTarget).get('reason'));void run(async()=>{await mutate({action:'void',payment_id:entry.id,reason});setVoidId('');setSuccess("The payment has been canceled and saved in history.");await refresh();});}}>
          <label className="field"><span>Reason for cancellation</span><input name="reason" required maxLength={500} placeholder="For example wrong amount" /></label><button disabled={busy}>Confirm cancellation</button><button type="button" className="secondary ml-2" onClick={()=>setVoidId('')}>Cancel</button></form>:null}
      </div>)}
    </article>
    <details className="card space-y-4"><summary className="cursor-pointer font-semibold">Agreed hourly / daily wage</summary>
      <p className="small">The change is valid from the selected date and recalculates the work from that date until the next change. The earlier agreement remains preserved.</p>
      <form className="space-y-4" onSubmit={e=>{e.preventDefault();const fields=Object.fromEntries(new FormData(e.currentTarget));void run(async()=>{await mutate({...fields,action:'rate'});setSuccess("The agreed price has been saved.");await refresh();});}}>
        <fieldset disabled={busy} className="space-y-4"><WorkerPayFields key={JSON.stringify(data.worker)} worker={data.worker} />
          <label className="field"><span>It is applied from</span><input name="effective_from" type="date" defaultValue={localToday()} max={localToday()} required /></label><button>Save the deal</button></fieldset>
      </form>
      <div className="space-y-2">{data.rates.map(rate=><p className="small" key={rate.effective_from}>{rate.effective_from==='1900-01-01'?"Initial agreement":`By ${hrDate(rate.effective_from)}`} · {money(Math.round(Number(rate.rate)*100))} / {rate.pay_basis==='hourly'?"hour":rate.daily_mode==='full'?"day":`${rate.daily_hours} h (razmjerno)`}</p>)}</div>
      <p className="small">The initial hourly rates were taken from the existing records. For an earlier daily rate, enter an agreement with the appropriate start date.</p>
    </details>
    {data.cancelledPayments.length?<details className="card"><summary className="cursor-pointer font-semibold">Canceled payments ({data.cancelledPayments.length})</summary>{data.cancelledPayments.map(p=><p className="small mt-3" key={p.id}>{hrDate(p.payment_date)} · {money(Math.round(Number(p.amount)*100))} · {p.cancellation_reason}</p>)}</details>:null}
  </div>;
}
