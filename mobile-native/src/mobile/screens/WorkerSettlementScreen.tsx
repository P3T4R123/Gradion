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
  async function headers() {const {data}=await supabase.auth.getSession();if(!data.session)throw new Error('Prijavi se ponovno.');return {Authorization:`Bearer ${data.session.access_token}`};}
  async function load(nextFrom=from,nextTo=to) {
    const response=await fetch(`${endpoint}?${new URLSearchParams({from:nextFrom,to:nextTo})}`,{headers:await headers()});
    const result=await response.json();if(!response.ok)throw new Error(result.error||'Obračun nije dostupan.');
    if(live.current)setData(result);
  }
  useEffect(()=>{live.current=true;void load().catch(e=>{if(live.current)setError(e.message);}).finally(()=>{if(live.current)setLoading(false);});return ()=>{live.current=false;};},[worker.id]);
  useEffect(()=>{const listener=BackHandler.addEventListener('hardwareBackPress',()=>{onClose();return true;});return ()=>listener.remove();},[onClose]);
  async function run(task:()=>Promise<void>) {
    if(locked.current)return;locked.current=true;setBusy(true);setError('');setSuccess('');
    try {await task();} catch(e){if(live.current)setError(e instanceof Error?e.message:'Pokušaj ponovno.');}
    finally {locked.current=false;if(live.current)setBusy(false);}
  }
  async function change(input:Record<string,unknown>) {
    const response=await fetch(endpoint,{method:'POST',headers:{...await headers(),'Content-Type':'application/json'},body:JSON.stringify(input)});
    const result=await response.json();if(!response.ok)throw new Error(result.error||'Spremanje nije uspjelo.');
  }
  async function pdf() {
    if(!data)return;
    const url=`${endpoint}?${new URLSearchParams({from:data.from,to:data.to,format:'pdf'})}`;
    if(Platform.OS==='web') {
      const response=await fetch(url,{headers:await headers()});if(!response.ok)throw new Error('PDF nije dostupan.');
      const blob=await response.blob(),href=URL.createObjectURL(blob);const link=document.createElement('a');link.href=href;link.download=`Obracun-${worker.name}-${data.to}.pdf`;link.click();setTimeout(()=>URL.revokeObjectURL(href),10000);
    } else {
      const file=await File.downloadFileAsync(url,new File(Paths.cache,`Obracun-${worker.id}-${data.to}.pdf`),{headers:await headers(),idempotent:true});
      if(!(await Sharing.isAvailableAsync()))throw new Error('Na ovom uređaju nije dostupno dijeljenje. PDF je spremljen u privremenu memoriju.');
      await Sharing.shareAsync(file.uri,{mimeType:'application/pdf',dialogTitle:`Obračun - ${worker.name}`});
    }
  }
  return <View style={styles.container}>
    <Pill label="← Svi radnici" onPress={onClose} /><Text style={styles.title}>{worker.name}</Text><Text style={styles.meta}>Rad, isplate i predujmovi na jednom mjestu.</Text>
    {error?<Text accessibilityRole="alert" style={styles.error}>{error}</Text>:null}{success?<Text style={styles.success}>{success}</Text>:null}
    {loading?<ActivityIndicator color={colors.ink} />:null}
    <SectionCard title="Razdoblje obračuna"><Field label="Od"><SettlementDatePicker label="Od datuma" value={from} onChange={setFrom} allowEmpty /></Field><Field label="Do"><SettlementDatePicker label="Do datuma" value={to} onChange={setTo} /></Field>
      <PrimaryButton label={busy?'Učitavam…':'Prikaži razdoblje'} disabled={busy||loading} onPress={()=>void run(()=>load())} />
      <Pill label="Cijela evidencija" onPress={()=>{if(busy)return;setFrom('');setTo(todayIso());void run(()=>load('',todayIso()));}} /></SectionCard>
    {!data&&!loading?<SectionCard><EmptyState title="Obračun nije učitan" subtitle="Provjeri vezu i pokušaj ponovno." /></SectionCard>:null}
    {data?<>
      <SectionCard title="Stanje na kraju razdoblja"><StatCard label="Zarađeno u razdoblju" value={money(data.earnedCents)} meta={`${data.workDays} dana · ${data.totalHours} h`} />
        <StatCard label="Isplaćeno, uključujući predujmove" value={money(data.paidCents)} />
        <StatCard label={data.balanceCents<0?'Predujam za budući rad':data.balanceCents>0?'Preostalo za isplatiti':'Podmireno'} value={money(Math.abs(data.balanceCents))} tone="ink" />
        <Text style={styles.meta}>Preneseni saldo: {money(data.openingCents)}. Pozitivan saldo znači dug prema radniku, a negativan novac primljen unaprijed.</Text>
        <PrimaryButton label={busy?'Pričekaj…':'Preuzmi / podijeli PDF'} disabled={busy} onPress={()=>void run(pdf)} /></SectionCard>
      <SectionCard title="Evidentiraj isplatu" subtitle="Datum kada si radniku stvarno dao novac.">
        <Field label="Iznos (EUR)"><AppTextInput accessibilityLabel="Iznos isplate" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0,00" editable={!busy} /></Field>
        <Field label="Datum isplate"><SettlementDatePicker label="Datum isplate" value={date} onChange={setDate} /></Field>
        <View style={styles.row}><Pill label="Isplata za rad" active={kind==='payment'} onPress={()=>setKind('payment')} /><Pill label="Predujam" active={kind==='advance'} onPress={()=>setKind('advance')} /></View>
        <Field label="Napomena"><AppTextInput value={note} onChangeText={setNote} placeholder="Npr. gotovina" maxLength={500} editable={!busy} /></Field>
        <PrimaryButton label={busy?'Spremam…':'Spremi isplatu'} disabled={busy} onPress={()=>void run(async()=>{
          await change({action:'payment',amount,payment_date:date,kind,note,request_id:requestKey.current});
          requestKey.current=key();setAmount('');setNote('');setSuccess('Isplata je spremljena.');await load();
        })} /></SectionCard>
      <SectionCard title="Rad i isplate po danima">{data.entries.length===0?<Text style={styles.meta}>Nema rada ni isplata u razdoblju.</Text>:data.entries.map(entry=><View key={entry.id} style={styles.entry}>
        <Text style={styles.heading}>{entry.date.split('-').reverse().join('.')} · {entry.description}</Text>
        <Text style={styles.amount}>{entry.kind==='work'?`Zarađeno ${money(entry.earnedCents)}`:`Isplaćeno ${money(entry.paidCents)}`}</Text>
        {entry.kind==='work'?<><Text style={styles.meta}>{entry.hours} h · {money(Math.round(Number(entry.rate!.rate)*100))} / {entry.rate!.pay_basis==='hourly'?'sat':entry.rate!.daily_mode==='full'?'dan':`${entry.rate!.daily_hours} h, razmjerno`}</Text>
          {entry.logs.map(log=><Text style={styles.meta} key={log.id}>{log.project_name} · {log.start_time&&log.end_time?`${log.start_time.slice(0,5)} - ${log.end_time.slice(0,5)}${log.end_time<log.start_time?' (+1 dan)':''} · `:''}{log.hours} h{log.note?` · ${log.note}`:''}</Text>)}</>:<Text style={styles.meta}>{entry.payment?.note||'Bez napomene'}</Text>}
        <Text style={styles.heading}>Saldo: {money(entry.balanceCents)}</Text>
        {entry.payment?<Pill label="Poništi isplatu" onPress={()=>{setVoidId(voidId===entry.id?'':entry.id);setReason('');}} />:null}
        {voidId===entry.id?<><Field label="Razlog poništavanja"><AppTextInput value={reason} onChangeText={setReason} placeholder="Npr. pogrešan iznos" maxLength={500} /></Field><PrimaryButton label="Potvrdi poništavanje" disabled={busy||!reason.trim()} onPress={()=>void run(async()=>{await change({action:'void',payment_id:entry.id,reason});setVoidId('');setSuccess('Isplata je poništena.');await load();})} /><Pill label="Odustani" onPress={()=>setVoidId('')} /></>:null}
      </View>)}</SectionCard>
      <SectionCard title="Dogovorena satnica / dnevnica"><Pill label={showRate?'Sakrij dogovor':'Promijeni dogovor'} onPress={()=>setShowRate(!showRate)} />
        {showRate?<><Text style={styles.meta}>Primjenjuje se od odabranog datuma. Raniji dogovor ostaje sačuvan. Za postojeću dnevnicu odaberi datum kad je počela vrijediti.</Text>
          <View style={styles.row}><Pill label="Satnica" active={basis==='hourly'} onPress={()=>setBasis('hourly')} /><Pill label="Dnevnica" active={basis==='daily'} onPress={()=>setBasis('daily')} /></View>
          <Field label={basis==='daily'?'EUR po danu':'EUR po satu'}><AppTextInput value={rate} onChangeText={setRate} keyboardType="decimal-pad" /></Field>
          {basis==='daily'?<><View style={styles.row}><Pill label="Puna dnevnica" active={mode==='full'} onPress={()=>setMode('full')} /><Pill label="Razmjerno satima" active={mode==='proportional'} onPress={()=>setMode('proportional')} /></View>{mode==='proportional'?<Field label="Sati za jednu dnevnicu"><AppTextInput value={dayHours} onChangeText={setDayHours} keyboardType="decimal-pad" /></Field>:null}</>:null}
          <Field label="Primjenjuje se od"><SettlementDatePicker label="Dogovor od datuma" value={effective} onChange={setEffective} /></Field>
          <PrimaryButton label="Spremi dogovor" disabled={busy} onPress={()=>void run(async()=>{await change({action:'rate',pay_basis:basis,rate,daily_mode:mode,daily_hours:dayHours,effective_from:effective});setSuccess('Dogovorena cijena je spremljena.');await load();onUpdated();})} />
          {data.rates.map(term=><Text key={term.effective_from} style={styles.meta}>{term.effective_from==='1900-01-01'?'Početni dogovor':`Od ${term.effective_from}`} · {money(Math.round(Number(term.rate)*100))} / {term.pay_basis==='daily'?'dan':'sat'}</Text>)}
        </>:null}</SectionCard>
      {data.cancelledPayments.length?<SectionCard title="Poništene isplate">{data.cancelledPayments.map(p=><Text key={p.id} style={styles.meta}>{p.payment_date} · {formatCurrency(Number(p.amount))} · {p.cancellation_reason}</Text>)}</SectionCard>:null}
    </>:null}
  </View>;
}
const styles=StyleSheet.create({container:{gap:spacing.lg},title:{fontSize:28,fontWeight:'700',color:colors.textStrong},meta:{fontSize:14,lineHeight:21,color:colors.textMuted},heading:{fontSize:15,fontWeight:'700',color:colors.textStrong},amount:{fontSize:19,fontWeight:'700',color:colors.ink},row:{flexDirection:'row',flexWrap:'wrap',gap:8},entry:{gap:10,paddingVertical:16,borderBottomWidth:1,borderBottomColor:colors.border},error:{padding:14,backgroundColor:'#fef2f2',color:colors.danger,borderRadius:10},success:{padding:14,backgroundColor:colors.successTint,color:colors.success,borderRadius:10}});
