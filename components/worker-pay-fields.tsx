'use client';
import { useState } from 'react';
import type { SettlementWorker } from '@/lib/worker-settlement';

export function WorkerPayFields({worker}:{worker?:SettlementWorker}) {
  const [basis,setBasis]=useState(worker?.pay_basis??'hourly');
  const [mode,setMode]=useState(worker?.daily_mode??'full');
  return <div className="grid gap-3 sm:grid-cols-2">
    <label className="field"><span>Agreed settlement</span><select name="pay_basis" value={basis} onChange={e=>setBasis(e.target.value as 'hourly'|'daily')}>
      <option value="hourly">Hourly rate</option><option value="daily">Diary</option></select></label>
    <label className="field"><span>{basis==='daily'?"Daily allowance (EUR / day)":"Hourly rate (EUR / hour)"}</span>
      <input key={basis} name="rate" type="number" min="0" step="0.01" required defaultValue={basis==='daily'?worker?.daily_rate??0:worker?.hourly_rate??0} /></label>
    {basis==='daily'?<><label className="field"><span>For a shorter working day</span><select name="daily_mode" value={mode} onChange={e=>setMode(e.target.value as 'full'|'proportional')}>
      <option value="full">Full daily wage</option><option value="proportional">In proportion to hours worked</option></select></label>
      {mode==='proportional'?<label className="field"><span>Hours for one daily wage</span><input name="daily_hours" type="number" min="0.01" max="24" step="0.01" defaultValue={worker?.daily_hours??8} required /></label>:<input type="hidden" name="daily_hours" value="8" />}</>:null}
  </div>;
}
