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
    if(!response.ok) throw new Error(result.error||'Obračun nije dostupan.');
    setData(result);
  }
  async function run(task:()=>Promise<void>) {
    if(pending.current) return;
    pending.current=true;setBusy(true);setError('');setSuccess('');
    try { await task(); } catch(e) { setError(e instanceof Error?e.message:'Pokušaj ponovno.'); }
    finally {pending.current=false;setBusy(false);}
  }
  async function mutate(input:Record<string,unknown>) {
    const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
    const result=await response.json(); if(!response.ok) throw new Error(result.error||'Spremanje nije uspjelo.');
  }
  function submitPayment(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();const form=event.currentTarget;const fields=Object.fromEntries(new FormData(form));
    void run(async()=>{
      await mutate({...fields,action:'payment',request_id:paymentRequest.current});
      paymentRequest.current=requestId(); form.reset();setSuccess('Isplata je spremljena.');await refresh();
    });
  }
  return <div className="space-y-5">
    <div className="card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="small">Rad i isplate po radniku</p>
        <h2 className="section-title">{data.worker.name}</h2><p className="section-subtitle">{data.worker.is_active?'Aktivan radnik':'Arhiviran radnik'} · Sve isplate uključuju predujmove.</p></div>
        <a href={`${endpoint}?${new URLSearchParams({from:data.from,to:data.to,format:'pdf'})}`} className="button" download>Preuzmi PDF</a></div>
      <form className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={e=>{e.preventDefault();void run(()=>refresh());}}>
        <label className="field"><span>Od (prazno = od početka)</span><input type="date" value={from} onChange={e=>setFrom(e.target.value)} max={to} /></label>
        <label className="field"><span>Do</span><input type="date" value={to} onChange={e=>setTo(e.target.value)} min={from} required /></label>
        <button type="submit" disabled={busy}>Prikaži razdoblje</button>
      </form>
      <div className="flex flex-wrap gap-2"><button className="secondary" disabled={busy} onClick={()=>{setFrom('');setTo(localToday());void run(()=>refresh('',localToday()));}}>Cijela evidencija</button>
        <button className="secondary" disabled={busy} onClick={()=>{const start=localToday().slice(0,7)+'-01';setFrom(start);setTo(localToday());void run(()=>refresh(start,localToday()));}}>Ovaj mjesec</button></div>
    </div>
    {error?<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</p>:null}
    {success?<p role="status" className="rounded-xl bg-emerald-50 p-4 text-emerald-800">{success}</p>:null}
    <div className="grid gap-3 sm:grid-cols-3">
      <article className="stat-card"><p className="stat-label">Zarađeno u razdoblju</p><p className="stat-value">{money(data.earnedCents)}</p><p className="small">{data.workDays} dana · {data.totalHours.toLocaleString('hr-HR')} h</p></article>
      <article className="stat-card"><p className="stat-label">Isplaćeno u razdoblju</p><p className="stat-value">{money(data.paidCents)}</p><p className="small">Isplate i predujmovi</p></article>
      <article className="stat-card"><p className="stat-label">{balanceLabel(data.balanceCents)}</p><p className="stat-value">{money(Math.abs(data.balanceCents))}</p><p className="small">Stanje na {hrDate(data.to)}</p></article>
    </div>
    <div className="card"><p className="small">Preneseno prije razdoblja: <strong>{money(data.openingCents)}</strong>. Pozitivan saldo znači da trebaš isplatiti radnika. Negativan saldo znači da je primio novac unaprijed.</p></div>
    <form className="form-shell" onSubmit={submitPayment}>
      <h3 className="section-title">Evidentiraj isplatu</h3><p className="section-subtitle">Upiši stvarni datum kada si radniku dao novac.</p>
      <fieldset disabled={busy} className="space-y-4">
        <div className="form-grid"><label className="field"><span>Iznos (EUR)</span><input name="amount" type="number" inputMode="decimal" min="0.01" step="0.01" required placeholder="0,00" /></label>
          <label className="field"><span>Datum isplate</span><input name="payment_date" type="date" required max={localToday()} defaultValue={localToday()} /></label>
          <label className="field"><span>Vrsta</span><select name="kind"><option value="payment">Isplata za rad</option><option value="advance">Predujam / unaprijed</option></select></label>
          <label className="field"><span>Napomena (neobavezno)</span><input name="note" maxLength={500} placeholder="Npr. gotovina, uplata na račun" /></label></div>
        <button type="submit">{busy?'Spremam…':'Spremi isplatu'}</button>
      </fieldset>
    </form>
    <article className="card space-y-4"><h3 className="section-title">Rad i isplate po danima</h3>
      {data.entries.length===0?<p className="small">Nema rada ni isplata u odabranom razdoblju.</p>:data.entries.map(entry=><div key={entry.id} className="rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><strong>{hrDate(entry.date)} · {entry.description}</strong><span className="text-sm font-semibold">{entry.kind==='work'?`+ ${money(entry.earnedCents)}`:`Isplaćeno ${money(entry.paidCents)}`}</span></div>
        {entry.kind==='work'?<><p className="small">{entry.hours.toLocaleString('hr-HR')} h · {money(Math.round(Number(entry.rate!.rate)*100))} / {entry.rate!.pay_basis==='hourly'?'sat':entry.rate!.daily_mode==='full'?'dan':`${entry.rate!.daily_hours} h, razmjerno`}</p>
          {entry.logs.map(log=><div key={log.id} className="small break-words"><strong>{log.project_name}</strong> · {log.start_time&&log.end_time?`${log.start_time.slice(0,5)} – ${log.end_time.slice(0,5)}${log.end_time<log.start_time?' (+1 dan)':''} · `:''}{Number(log.hours).toLocaleString('hr-HR')} h{log.note?` · ${log.note}`:''}</div>)}</>:<p className="small break-words">{entry.payment?.note||'Bez napomene'}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3"><p className="small">Saldo nakon unosa: <strong>{money(entry.balanceCents)}</strong></p>
          {entry.payment?<button type="button" className="secondary" disabled={busy} onClick={()=>setVoidId(voidId===entry.id?'':entry.id)}>Poništi isplatu</button>:null}</div>
        {voidId===entry.id?<form className="space-y-3" onSubmit={e=>{e.preventDefault();const reason=String(new FormData(e.currentTarget).get('reason'));void run(async()=>{await mutate({action:'void',payment_id:entry.id,reason});setVoidId('');setSuccess('Isplata je poništena i sačuvana u povijesti.');await refresh();});}}>
          <label className="field"><span>Razlog poništavanja</span><input name="reason" required maxLength={500} placeholder="Npr. pogrešan iznos" /></label><button disabled={busy}>Potvrdi poništavanje</button><button type="button" className="secondary ml-2" onClick={()=>setVoidId('')}>Odustani</button></form>:null}
      </div>)}
    </article>
    <details className="card space-y-4"><summary className="cursor-pointer font-semibold">Dogovorena satnica / dnevnica</summary>
      <p className="small">Promjena vrijedi od odabranog datuma i preračunava rad od tog datuma do sljedeće promjene. Raniji dogovor ostaje sačuvan.</p>
      <form className="space-y-4" onSubmit={e=>{e.preventDefault();const fields=Object.fromEntries(new FormData(e.currentTarget));void run(async()=>{await mutate({...fields,action:'rate'});setSuccess('Dogovorena cijena je spremljena.');await refresh();});}}>
        <fieldset disabled={busy} className="space-y-4"><WorkerPayFields key={JSON.stringify(data.worker)} worker={data.worker} />
          <label className="field"><span>Primjenjuje se od</span><input name="effective_from" type="date" defaultValue={localToday()} max={localToday()} required /></label><button>Spremi dogovor</button></fieldset>
      </form>
      <div className="space-y-2">{data.rates.map(rate=><p className="small" key={rate.effective_from}>{rate.effective_from==='1900-01-01'?'Početni dogovor':`Od ${hrDate(rate.effective_from)}`} · {money(Math.round(Number(rate.rate)*100))} / {rate.pay_basis==='hourly'?'sat':rate.daily_mode==='full'?'dan':`${rate.daily_hours} h (razmjerno)`}</p>)}</div>
      <p className="small">Početne satnice preuzete su iz postojeće evidencije. Za raniju dnevnicu unesi dogovor s odgovarajućim početnim datumom.</p>
    </details>
    {data.cancelledPayments.length?<details className="card"><summary className="cursor-pointer font-semibold">Poništene isplate ({data.cancelledPayments.length})</summary>{data.cancelledPayments.map(p=><p className="small mt-3" key={p.id}>{hrDate(p.payment_date)} · {money(Math.round(Number(p.amount)*100))} · {p.cancellation_reason}</p>)}</details>:null}
  </div>;
}
