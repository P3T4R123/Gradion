import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Platform, StyleSheet, Text, View } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { supabase, webAppUrl } from '../../lib/supabase';
import { formatCurrency, todayIso } from '../../lib/format';
import { colors, spacing } from '../../theme';
import { AppTextInput, EmptyState, Field, Pill, PrimaryButton, SectionCard, StatCard } from '../components';
import { SettlementDatePicker } from '../SettlementDatePicker';
import type { WorkerStatement } from '../../../../lib/worker-settlement';
import type { Worker } from '../types';

const money=(cents:number)=>formatCurrency(cents/100);
const key=()=>`payment-${Date.now()}-${Math.random().toString(36).slice(2)}`;
export function WorkerSettlementScreen({worker,onClose,onUpdated}:{worker:Worker;onClose:()=>void;onUpdated:()=>void}) {
  const [data,setData]=useState<WorkerStatement|null>(null),[from,setFrom]=useState(''),[to,setTo]=useState(todayIso());
  const [amount,setAmount]=useState(''),[date,setDate]=useState(todayIso()),[kind,setKind]=useState<'payment'|'advance'>('payment'),[note,setNote]=useState('');
  const [basis,setBasis]=useState<'hourly'|'daily'>(worker.pay_basis??'hourly'),[rate,setRate]=useState(String(worker.pay_basis==='daily'?worker.daily_rate??0:worker.hourly_rate??0));
  const [mode,setMode]=useState<'full'|'proportional'>(worker.daily_mode??'full'),[dayHours,setDayHours]=useState(String(worker.daily_hours??8)),[effective,setEffective]=useState(todayIso()),[showRate,setShowRate]=useState(false);
  const [voidId,setVoidId]=useState(''),[reason,setReason]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState('');
  const locked=useRef(false),requestKey=useRef(key()),live=useRef(true);
  const endpoint=`${webAppUrl}/api/workers/${worker.id}/settlement`;
  async function headers() {const {data}=await supabase.auth.getSession();if(!data.session)throw new Error("Log in again.");return {Authorization:`Bearer ${data.session.access_token}`};}
  async function load(nextFrom=from,nextTo=to) {
    const response=await fetch(`${endpoint}?${new URLSearchParams({from:nextFrom,to:nextTo})}`,{headers:await headers()});
    const result=await response.json();if(!response.ok)throw new Error(result.error||"Calculation is not available.");
    if(live.current)setData(result);
  }
  useEffect(()=>{live.current=true;void load().catch(e=>{if(live.current)setError(e.message);}).finally(()=>{if(live.current)setLoading(false);});return ()=>{live.current=false;};},[worker.id]);
  useEffect(()=>{const listener=BackHandler.addEventListener('hardwareBackPress',()=>{onClose();return true;});return ()=>listener.remove();},[onClose]);
  async function run(task:()=>Promise<void>) {
    if(locked.current)return;locked.current=true;setBusy(true);setError('');setSuccess('');
    try {await task();} catch(e){if(live.current)setError(e instanceof Error?e.message:"Try again.");}
    finally {locked.current=false;if(live.current)setBusy(false);}
  }
  async function change(input:Record<string,unknown>) {
    const response=await fetch(endpoint,{method:'POST',headers:{...await headers(),'Content-Type':'application/json'},body:JSON.stringify(input)});
    const result=await response.json();if(!response.ok)throw new Error(result.error||"Save failed.");
  }
  async function pdf() {
    if(!data)return;
    const url=`${endpoint}?${new URLSearchParams({from:data.from,to:data.to,format:'pdf'})}`;
    if(Platform.OS==='web') {
      const response=await fetch(url,{headers:await headers()});if(!response.ok)throw new Error("PDF not available.");
      const blob=await response.blob(),href=URL.createObjectURL(blob);const link=document.createElement('a');link.href=href;link.download=`Obracun-${worker.name}-${data.to}.pdf`;link.click();setTimeout(()=>URL.revokeObjectURL(href),10000);
    } else {
      const file=await File.downloadFileAsync(url,new File(Paths.cache,`Obracun-${worker.id}-${data.to}.pdf`),{headers:await headers(),idempotent:true});
      if(!(await Sharing.isAvailableAsync()))throw new Error("Sharing is not available on this device. The PDF is saved in the temporary memory.");
      await Sharing.shareAsync(file.uri,{mimeType:'application/pdf',dialogTitle:`Calculation - ${worker.name}`});
    }
  }
  return <View style={styles.container}>
    <Pill label="← All workers" onPress={onClose} /><Text style={styles.title}>{worker.name}</Text><Text style={styles.meta}>Work, payments and advances in one place.</Text>
    {error?<Text accessibilityRole="alert" style={styles.error}>{error}</Text>:null}{success?<Text style={styles.success}>{success}</Text>:null}
    {loading?<ActivityIndicator color={colors.ink} />:null}
    <SectionCard title="Settlement period"><Field label="Of"><SettlementDatePicker label="From the date" value={from} onChange={setFrom} allowEmpty /></Field><Field label="Do"><SettlementDatePicker label="To date" value={to} onChange={setTo} /></Field>
      <PrimaryButton label={busy?"Loading...":"Show period"} disabled={busy||loading} onPress={()=>void run(()=>load())} />
      <Pill label="All records" onPress={()=>{if(busy)return;setFrom('');setTo(todayIso());void run(()=>load('',todayIso()));}} /></SectionCard>
    {!data&&!loading?<SectionCard><EmptyState title="Calculation not loaded" subtitle="Check the connection and try again." /></SectionCard>:null}
    {data?<>
      <SectionCard title="Balance at the end of the period"><StatCard label="Earned in the period" value={money(data.earnedCents)} meta={`  ${data.workDays} dana · ${data.totalHours} h`} />
        <StatCard label="Paid, including advances" value={money(data.paidCents)} />
        <StatCard label={data.balanceCents<0?"Advance payment for future work":data.balanceCents>0?"Remaining to be paid":"Settled"} value={money(Math.abs(data.balanceCents))} tone="ink" />
        <Text style={styles.meta}>Opening balance: {money(data.openingCents)}. A positive balance is owed to the worker. A negative balance indicates an advance.</Text>
        <PrimaryButton label={busy?"Wait...":"Download / Share PDF"} disabled={busy} onPress={()=>void run(pdf)} /></SectionCard>
      <SectionCard title="Record a payment" subtitle="The date when you actually gave the worker money.">
        <Field label="Amount (EUR)"><AppTextInput accessibilityLabel="Payment amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0,00" editable={!busy} /></Field>
        <Field label="Date of payment"><SettlementDatePicker label="Date of payment" value={date} onChange={setDate} /></Field>
        <View style={styles.row}><Pill label="Payment for work" active={kind==='payment'} onPress={()=>setKind('payment')} /><Pill label="Advance" active={kind==='advance'} onPress={()=>setKind('advance')} /></View>
        <Field label="Remark"><AppTextInput value={note} onChangeText={setNote} placeholder="For example cash" maxLength={500} editable={!busy} /></Field>
        <PrimaryButton label={busy?"Saving…":"Save payment"} disabled={busy} onPress={()=>void run(async()=>{
          await change({action:'payment',amount,payment_date:date,kind,note,request_id:requestKey.current});
          requestKey.current=key();setAmount('');setNote('');setSuccess("The payment has been saved.");await load();
        })} /></SectionCard>
      <SectionCard title="Work and payments per day">{data.entries.length===0?<Text style={styles.meta}>There is no work or payments in the period.</Text>:data.entries.map(entry=><View key={entry.id} style={styles.entry}>
        <Text style={styles.heading}>{entry.date.split('-').reverse().join('.')} · {entry.description}</Text>
        <Text style={styles.amount}>{entry.kind==='work'?`Earned ${money(entry.earnedCents)}`:`Paid ${money(entry.paidCents)}`}</Text>
        {entry.kind==='work'?<><Text style={styles.meta}>{entry.hours} h · {money(Math.round(Number(entry.rate!.rate)*100))} / {entry.rate!.pay_basis==='hourly'?"hour":entry.rate!.daily_mode==='full'?"day":`${entry.rate!.daily_hours} h, razmjerno`}</Text>
          {entry.logs.map(log=><Text style={styles.meta} key={log.id}>{log.project_name} · {log.start_time&&log.end_time?`${log.start_time.slice(0,5)} - ${log.end_time.slice(0,5)}${log.end_time<log.start_time?' (+1 day)':''} ·`:''}{log.hours} h{log.note?` · ${log.note}`:''}</Text>)}</>:<Text style={styles.meta}>{entry.payment?.note||"No note"}</Text>}
        <Text style={styles.heading}>Balance: {money(entry.balanceCents)}</Text>
        {entry.payment?<Pill label="Cancel payment" onPress={()=>{setVoidId(voidId===entry.id?'':entry.id);setReason('');}} />:null}
        {voidId===entry.id?<><Field label="Reason for cancellation"><AppTextInput value={reason} onChangeText={setReason} placeholder="For example wrong amount" maxLength={500} /></Field><PrimaryButton label="Confirm cancellation" disabled={busy||!reason.trim()} onPress={()=>void run(async()=>{await change({action:'void',payment_id:entry.id,reason});setVoidId('');setSuccess("The payment has been cancelled.");await load();})} /><Pill label="Cancel" onPress={()=>setVoidId('')} /></>:null}
      </View>)}</SectionCard>
      <SectionCard title="Agreed hourly / daily wage"><Pill label={showRate?"Hide deal":"Change pay terms"} onPress={()=>setShowRate(!showRate)} />
        {showRate?<><Text style={styles.meta}>It applies from the selected date. The earlier agreement remains preserved. For the existing daily allowance, select the date when it started to be valid.</Text>
          <View style={styles.row}><Pill label="Hourly rate" active={basis==='hourly'} onPress={()=>setBasis('hourly')} /><Pill label="Diary" active={basis==='daily'} onPress={()=>setBasis('daily')} /></View>
          <Field label={basis==='daily'?"EUR per day":"EUR per hour"}><AppTextInput value={rate} onChangeText={setRate} keyboardType="decimal-pad" /></Field>
          {basis==='daily'?<><View style={styles.row}><Pill label="Full daily wage" active={mode==='full'} onPress={()=>setMode('full')} /><Pill label="Prorated by hours" active={mode==='proportional'} onPress={()=>setMode('proportional')} /></View>{mode==='proportional'?<Field label="Hours for one daily wage"><AppTextInput value={dayHours} onChangeText={setDayHours} keyboardType="decimal-pad" /></Field>:null}</>:null}
          <Field label="It is applied from"><SettlementDatePicker label="Agreement from date" value={effective} onChange={setEffective} /></Field>
          <PrimaryButton label="Save the deal" disabled={busy} onPress={()=>void run(async()=>{await change({action:'rate',pay_basis:basis,rate,daily_mode:mode,daily_hours:dayHours,effective_from:effective});setSuccess("The agreed price has been saved.");await load();onUpdated();})} />
          {data.rates.map(term=><Text key={term.effective_from} style={styles.meta}>{term.effective_from==='1900-01-01'?"Initial agreement":`By ${term.effective_from}`} · {money(Math.round(Number(term.rate)*100))} / {term.pay_basis==='daily'?"day":"hour"}</Text>)}
        </>:null}</SectionCard>
      {data.cancelledPayments.length?<SectionCard title="Canceled payments">{data.cancelledPayments.map(p=><Text key={p.id} style={styles.meta}>{p.payment_date} · {formatCurrency(Number(p.amount))} · {p.cancellation_reason}</Text>)}</SectionCard>:null}
    </>:null}
  </View>;
}
const styles=StyleSheet.create({container:{gap:spacing.lg},title:{fontSize:28,fontWeight:'700',color:colors.textStrong},meta:{fontSize:14,lineHeight:21,color:colors.textMuted},heading:{fontSize:15,fontWeight:'700',color:colors.textStrong},amount:{fontSize:19,fontWeight:'700',color:colors.ink},row:{flexDirection:'row',flexWrap:'wrap',gap:8},entry:{gap:10,paddingVertical:16,borderBottomWidth:1,borderBottomColor:colors.border},error:{padding:14,backgroundColor:'#fef2f2',color:colors.danger,borderRadius:10},success:{padding:14,backgroundColor:colors.successTint,color:colors.success,borderRadius:10}});
