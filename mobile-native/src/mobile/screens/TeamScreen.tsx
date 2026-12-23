import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { formatCurrency } from "../../lib/format";
import { colors, radius, spacing } from "../../theme";
import { AppTextInput, EmptyState, Field, Pill, PrimaryButton, SectionCard, StatCard } from "../components";
import type { Project, WorkLogRow, Worker } from "../types";
import { WorkerSettlementScreen } from './WorkerSettlementScreen';
import { supabase, webAppUrl } from '../../lib/supabase';

function monthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}
function monthTitle(value: string) {
  const [year, month] = value.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}
function shiftMonth(value: string, delta: number) {
  const [year, month] = value.split("-").map(Number);
  const next = new Date(year, month - 1 + delta, 1);
  return monthKey(next);
}
function dateForDay(value: string, day: number) {
  const [year, month] = value.split("-").map(Number);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
function dayCount(value: string) {
  const [year, month] = value.split("-").map(Number);
  return new Date(year, month, 0).getDate();
}

export function TeamScreen({ workers, projects, workLogs, savingWorker, onSaveWorker, onSetWorkerActive, onWorkerUpdated }: {
  workers: Worker[];
  projects: Project[];
  workLogs: WorkLogRow[];
  savingWorker: boolean;
  onSaveWorker: (name: string, rate: number, basis:'hourly'|'daily', mode:'full'|'proportional') => Promise<boolean>;
  onSetWorkerActive: (worker: Worker, active: boolean) => void;
  onWorkerUpdated: () => void;
}) {
  const currentMonth = monthKey();
  const [month, setMonth] = useState(currentMonth);
  const [selectedDate, setSelectedDate] = useState(dateForDay(currentMonth, new Date().getDate()));
  const [name, setName] = useState("");
  const [rate, setRate] = useState("");
  const [basis,setBasis]=useState<'hourly'|'daily'>('hourly');
  const [dailyMode,setDailyMode]=useState<'full'|'proportional'>('full');
  const [selectedWorkerId,setSelectedWorkerId]=useState<string|null>(null);
  const [balances,setBalances]=useState<Array<{workerId:string;earnedCents:number;paidCents:number;balanceCents:number}>|null>(null);
  const [balanceError,setBalanceError]=useState('');
  const [revision,setRevision]=useState(0);
  useEffect(()=>{let live=true;setBalances(null);setBalanceError('');
    void (async()=>{const {data}=await supabase.auth.getSession();const response=await fetch(`${webAppUrl}/api/workers/settlements`,{headers:{Authorization:`Bearer ${data.session?.access_token??''}`}});
      const result=await response.json();if(!response.ok)throw new Error(result.error||"Calculations are not available.");if(live)setBalances(result);
    })().catch(error=>{if(live)setBalanceError(error.message);});return ()=>{live=false;};
  },[workers,workLogs,revision]);
  const [showArchive, setShowArchive] = useState(false);
  const workerMap = useMemo(() => new Map(workers.map((worker) => [worker.id, worker])), [workers]);
  const activeWorkers = workers.filter((worker) => worker.is_active);
  const activeBalances = balances?.filter((row) => workerMap.get(row.workerId)?.is_active) ?? [];
  const archivedWorkers = workers.filter((worker) => !worker.is_active);
  const monthLogs = useMemo(() => workLogs.filter((log) => log.date.startsWith(month)), [month, workLogs]);
  const logsByDate = useMemo(() => {
    const map = new Map<string, WorkLogRow[]>();
    monthLogs.forEach((log) => map.set(log.date, [...(map.get(log.date) ?? []), log]));
    return map;
  }, [monthLogs]);
  const selectedLogs = logsByDate.get(selectedDate) ?? [];
  const totalHours = monthLogs.reduce((sum, log) => sum + Number(log.hours || 0), 0);
  const workerStats = useMemo(() => {
    const map = new Map<string, { hours: number; cost: number }>();
    monthLogs.forEach((log) => {
      const hours = Number(log.hours || 0);
      const old = map.get(log.worker_id) ?? { hours: 0, cost: 0 };
      map.set(log.worker_id, { hours: old.hours + hours, cost: 0 });
    });
    return [...map.entries()].sort((a, b) => b[1].hours - a[1].hours);
  }, [monthLogs, workerMap]);
  const projectStats = useMemo(() => {
    const map = new Map<string, number>();
    monthLogs.forEach((log) => map.set(log.project_id, (map.get(log.project_id) ?? 0) + Number(log.hours || 0)));
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [monthLogs]);
  const [year, monthNumber] = month.split("-").map(Number);
  const offset = (new Date(year, monthNumber - 1, 1).getDay() + 6) % 7;
  const cells: Array<number | null> = [...Array.from({ length: offset }, () => null), ...Array.from({ length: dayCount(month) }, (_, i) => i + 1)];

  const selectedWorker=workers.find(worker=>worker.id===selectedWorkerId);
  if(selectedWorker)return <WorkerSettlementScreen worker={selectedWorker} onClose={()=>{setSelectedWorkerId(null);setRevision(value=>value+1);}} onUpdated={onWorkerUpdated} />;
  const rateText=(worker:Worker)=>`${formatCurrency(Number(worker.pay_basis==='daily'?worker.daily_rate||0:worker.hourly_rate||0))} / ${worker.pay_basis==='daily'?"day":"hour"}`;
  return <View style={styles.container}>
    <View><Text style={styles.eyebrow}>Administration</Text><Text style={styles.title}>Team and hourly rates</Text><Text style={styles.subtitle}>Workers, construction site calendar and monthly statistics.</Text></View>
    <SectionCard title="Calculation and payments" subtitle="Complete records to date. Touch the worker for payment or PDF.">
      {balanceError?<Text style={styles.meta}>Calculations not loaded: {balanceError}</Text>:!balances?<Text style={styles.meta}>Loading calculations...</Text>:<>
        <StatCard label="Total remaining to be paid" value={formatCurrency(activeBalances.reduce((sum,row)=>sum+Math.max(0,row.balanceCents),0)/100)} tone="ink" />
        <StatCard label="Money in advance for future work" value={formatCurrency(activeBalances.reduce((sum,row)=>sum+Math.max(0,-row.balanceCents),0)/100)} />
        {activeWorkers.length===0?<EmptyState title="There are no active workers" subtitle="Add a worker or return a worker from the archive." />:null}
        {activeWorkers.map(worker=>{const summary=activeBalances.find(row=>row.workerId===worker.id);return <Pressable key={worker.id} accessibilityRole="button" accessibilityLabel={`Condition: ${worker.name}`} onPress={()=>setSelectedWorkerId(worker.id)} style={styles.row}><View style={styles.copy}><Text style={styles.name}>{worker.name}</Text><Text style={styles.meta}>Earned {formatCurrency((summary?.earnedCents??0)/100)} · Primio {formatCurrency((summary?.paidCents??0)/100)}</Text><Text style={styles.name}>{summary&&summary.balanceCents<0?"Advance":"To pay off"} {formatCurrency(Math.abs(summary?.balanceCents??0)/100)}</Text><Text style={styles.meta}>Calculation, payments and PDF →</Text></View></Pressable>;})}
      </>}
    </SectionCard>
    <SectionCard title="New worker" subtitle="Add a worker with an hourly or daily wage.">
      <Field label="Name of the worker"><AppTextInput value={name} onChangeText={setName} placeholder="Full name" /></Field>
      <View style={styles.monthRow}><Pill label="Hourly rate" active={basis==='hourly'} onPress={()=>setBasis('hourly')} /><Pill label="Diary" active={basis==='daily'} onPress={()=>setBasis('daily')} /></View>
      <Field label={basis==='daily'?"Daily allowance (EUR / day)":"Hourly rate (EUR / hour)"}><AppTextInput value={rate} onChangeText={setRate} keyboardType="decimal-pad" placeholder={basis==='daily'?'80,00':'10,00'} /></Field>
      {basis==='daily'?<View style={styles.monthRow}><Pill label="Full daily wage" active={dailyMode==='full'} onPress={()=>setDailyMode('full')} /><Pill label="Prorated (8 h)" active={dailyMode==='proportional'} onPress={()=>setDailyMode('proportional')} /></View>:null}
      <PrimaryButton label={savingWorker ? "Saving..." : "Add worker"} disabled={savingWorker||!name.trim()||!/^\d{1,9}([.,]\d{1,2})?$/.test(rate)} onPress={() => { const value = Number(rate.replace(",", ".")); if (name.trim() && Number.isFinite(value) && value >= 0) { void onSaveWorker(name.trim(), value,basis,dailyMode).then(ok=>{if(ok){setName('');setRate('');}}); } }} />
    </SectionCard>
    <SectionCard title="Workers" subtitle="Deletion is deactivation, so the hours history remains preserved.">
      {activeWorkers.length === 0 ? <EmptyState title="There are no active workers" subtitle="Add a worker or return a worker from the archive." /> : activeWorkers.map((worker) => <View key={worker.id} style={styles.row}><Pressable style={styles.copy} accessibilityRole="button" accessibilityLabel={`Calculation: ${worker.name}`} onPress={()=>setSelectedWorkerId(worker.id)}><Text style={styles.name}>{worker.name}</Text><Text style={styles.meta}>{rateText(worker)} · aktivan</Text><Text style={styles.meta}>Calculation, payments and PDF →</Text></Pressable><Pill label="Deactivate" onPress={() => onSetWorkerActive(worker, false)} /></View>)}
    </SectionCard>
    <SectionCard title={`Archive of workers ( ${archivedWorkers.length} )`} subtitle="Deactivated workers still have their hours history saved.">
      <Pill label={showArchive ? "Hide archive" : "Open archive"} onPress={() => setShowArchive((value) => !value)} />
      {showArchive && (archivedWorkers.length === 0 ? <EmptyState title="The archive is empty" subtitle="Deactivated workers will appear here." /> : archivedWorkers.map((worker) => <View key={worker.id} style={styles.row}><Pressable style={styles.copy} accessibilityRole="button" accessibilityLabel={`Calculation: ${worker.name}`} onPress={()=>setSelectedWorkerId(worker.id)}><Text style={styles.name}>{worker.name}</Text><Text style={styles.meta}>{rateText(worker)}· archived</Text><Text style={styles.meta}>Calculation, payments and PDF →</Text></Pressable><Pill label="Bring it back" onPress={() => onSetWorkerActive(worker, true)} /></View>))}
    </SectionCard>
    <SectionCard title={`Kalendar — ${monthTitle(month)}`} subtitle="Click the day for workers, site and hours.">
      <View style={styles.monthRow}><Pill label="‹" onPress={() => { const next = shiftMonth(month, -1); setMonth(next); setSelectedDate(dateForDay(next, 1)); }} /><Text style={styles.monthTitle}>{monthTitle(month)}</Text><Pill label="›" onPress={() => { const next = shiftMonth(month, 1); setMonth(next); setSelectedDate(dateForDay(next, 1)); }} /></View>
      <View style={styles.weekRow}>{["P", "U", "S", "Ch", "P", "S", "N"].map((day, i) => <Text key={`${day}-${i}`} style={styles.weekday}>{day}</Text>)}</View>
      <View style={styles.calendar}>{cells.map((day, index) => { if (!day) return <View key={`empty-${index}`} style={styles.cell} />; const date = dateForDay(month, day); const hours = (logsByDate.get(date) ?? []).reduce((sum, log) => sum + Number(log.hours || 0), 0); return <Pressable key={date} style={[styles.cell, date === selectedDate ? styles.cellSelected : null]} onPress={() => setSelectedDate(date)}><Text style={styles.day}>{day}</Text><Text style={hours ? styles.cellHours : styles.cellEmpty}>{hours ? `${hours.toFixed(1)}h` : "—"}</Text></Pressable>; })}</View>
      <View style={styles.selectedHeader}><Text style={styles.selectedTitle}>{selectedDate}</Text><Text style={styles.selectedTotal}>{selectedLogs.reduce((sum, log) => sum + Number(log.hours || 0), 0).toFixed(1)} h</Text></View>
      {selectedLogs.length === 0 ? <Text style={styles.empty}>There are no entries for this day.</Text> : selectedLogs.map((log) => <View key={log.id} style={styles.row}><View style={styles.copy}><Text style={styles.name}>{log.workers?.name ?? workerMap.get(log.worker_id)?.name ?? "Radnik"}</Text><Text style={styles.meta}>{log.projects?.name ?? projects.find((project) => project.id === log.project_id)?.name ?? "Site"}</Text></View><Text style={styles.hours}>{Number(log.hours || 0).toFixed(1)} h</Text></View>)}
    </SectionCard>
    <SectionCard title={`Statistika — ${monthTitle(month)}`} subtitle="For amounts, payments and balances, open the calculation of an individual employee.">
      <View style={styles.stats}><StatCard label="Total hours" value={`${totalHours.toFixed(1)} h`} /></View>
      <Text style={styles.heading}>By worker</Text>{workerStats.length === 0 ? <Text style={styles.empty}>No data for this month.</Text> : workerStats.map(([id, stat]) => <Pressable key={id} style={styles.statRow} onPress={()=>setSelectedWorkerId(id)}><Text style={styles.copy}>{workerMap.get(id)?.name ?? "Radnik"}</Text><Text style={styles.statValue}>{stat.hours.toFixed(1)}h · Calculation →</Text></Pressable>)}
      <Text style={styles.heading}>By construction site</Text>{projectStats.map(([id, hours]) => <View key={id} style={styles.statRow}><Text style={styles.copy}>{projects.find((project) => project.id === id)?.name ?? "Site"}</Text><Text style={styles.statValue}>{hours.toFixed(1)} h</Text></View>)}
    </SectionCard>
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: spacing.lg }, eyebrow: { fontSize: 12, letterSpacing: 1, textTransform: "uppercase", color: colors.textMuted, fontWeight: "700" }, title: { marginTop: 4, fontSize: 28, lineHeight: 34, color: colors.textStrong, fontWeight: "700" }, subtitle: { marginTop: 6, fontSize: 15, lineHeight: 22, color: colors.textMuted }, row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border }, copy: { flex: 1 }, name: { fontSize: 15, fontWeight: "700", color: colors.textStrong }, meta: { marginTop: 3, fontSize: 13, color: colors.textMuted }, monthRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, monthTitle: { flex: 1, textAlign: "center", fontWeight: "700", color: colors.textStrong, textTransform: "capitalize" }, weekRow: { flexDirection: "row", justifyContent: "space-between", marginTop: spacing.sm }, weekday: { width: "13.5%", textAlign: "center", fontSize: 12, fontWeight: "700", color: colors.textMuted }, calendar: { flexDirection: "row", flexWrap: "wrap", gap: 4 }, cell: { width: "13.5%", minHeight: 52, padding: 5, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border }, cellSelected: { borderColor: colors.ink, backgroundColor: colors.hero }, day: { fontWeight: "700", color: colors.textStrong }, cellHours: { marginTop: 7, fontSize: 11, fontWeight: "700", color: colors.ink }, cellEmpty: { marginTop: 7, fontSize: 11, color: colors.textMuted }, selectedHeader: { flexDirection: "row", justifyContent: "space-between", marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border }, selectedTitle: { fontWeight: "700", color: colors.textStrong }, selectedTotal: { fontWeight: "700", color: colors.ink }, empty: { paddingVertical: spacing.sm, color: colors.textMuted }, hours: { fontWeight: "700", color: colors.textStrong }, stats: { flexDirection: "row", gap: spacing.sm }, heading: { marginTop: spacing.md, marginBottom: spacing.xs, fontWeight: "700", color: colors.textStrong }, statRow: { flexDirection: "row", gap: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border }, statValue: { fontWeight: "700", color: colors.textStrong },
});
