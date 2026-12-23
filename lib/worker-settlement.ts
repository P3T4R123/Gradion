export type PayBasis = 'hourly' | 'daily';
export type PayRate = {
  effective_from: string; pay_basis: PayBasis; rate: number;
  daily_mode: 'full' | 'proportional'; daily_hours: number;
};
export type SettlementWorker = {
  id: string; name: string; is_active: boolean; hourly_rate: number;
  pay_basis: PayBasis; daily_rate: number; daily_mode: 'full' | 'proportional'; daily_hours: number;
};
export type SettlementLog = {
  id: string; date: string; hours: number; start_time: string | null; end_time: string | null;
  note: string | null; project_name: string;
};
export type WorkerPayment = {
  id: string; worker_id: string; payment_date: string; amount: number;
  kind: 'payment' | 'advance'; note: string; created_at: string;
  cancelled_at: string | null; cancellation_reason: string | null;
};
export type SettlementEntry = {
  id: string; date: string; kind: 'work' | 'payment' | 'advance'; description: string;
  hours: number; earnedCents: number; paidCents: number; balanceCents: number;
  logs: SettlementLog[]; rate?: PayRate; payment?: WorkerPayment;
};
export type WorkerStatement = {
  worker: SettlementWorker; from: string; to: string; openingCents: number;
  earnedCents: number; paidCents: number; balanceCents: number;
  totalHours: number; workDays: number; entries: SettlementEntry[]; rates: PayRate[];
  cancelledPayments: WorkerPayment[];
};

export const settlementMoney = (cents: number) => new Intl.NumberFormat('en-GB', {
  style: 'currency', currency: 'EUR', minimumFractionDigits: 2,
}).format(cents / 100);

export function localToday() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zagreb' }).format(new Date());
}
export function validDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= '1900-01-01' && value <= '9999-12-31'
    && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
}
export function parseMoney(value: unknown, positive = false) {
  const text = String(value ?? '').trim().replace(',', '.');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(text)) throw new Error("Enter the amount with a maximum of two decimal places.");
  const amount = Number(text);
  if (positive && amount <= 0) throw new Error("The payout amount must be greater than zero.");
  return amount;
}
export function payTerms(input: Record<string, unknown>) {
  const pay_basis = input.pay_basis === 'daily' ? 'daily' : input.pay_basis === 'hourly' ? 'hourly' : null;
  if (!pay_basis) throw new Error("Choose an hourly or daily rate.");
  const rate = parseMoney(input.rate ?? (pay_basis === 'daily' ? input.daily_rate : input.hourly_rate));
  const daily_mode = input.daily_mode === 'proportional' ? 'proportional' : 'full';
  const daily_hours = Number(String(input.daily_hours ?? 8).replace(',', '.'));
  if (!Number.isFinite(daily_hours) || daily_hours <= 0 || daily_hours > 24) throw new Error("A working day must have between 0 and 24 hours.");
  return { pay_basis, hourly_rate: pay_basis === 'hourly' ? rate : 0,
    daily_rate: pay_basis === 'daily' ? rate : 0, daily_mode, daily_hours };
}
export function balanceLabel(cents: number) {
  return cents < 0 ? "Advance payment for future work" : cents > 0 ? "Remaining to be paid" : "Settled";
}

function dayEarnings(logs: Array<{hours:number}>, rate: PayRate) {
  const hoursHundredths=logs.reduce((sum,log)=>sum+Math.round(Number(log.hours)*100),0);
  const rateCents=Math.round(Number(rate.rate)*100);
  const earnedCents=rate.pay_basis==='hourly'?Math.round(hoursHundredths*rateCents/100)
    :rate.daily_mode==='proportional'?Math.round(hoursHundredths*rateCents/(Number(rate.daily_hours)*100)):rateCents;
  return {hoursHundredths,earnedCents};
}

// Split each day's earnings between projects by worked hours. Largest-remainder
// allocation preserves the exact worker/day total, including the final cent.
export function allocateWorkLogEarnings<T extends {id:string;worker_id:string;date:string;hours:number}>(logs:T[], rates:Array<PayRate & {worker_id:string}>) {
  const groups=new Map<string,T[]>(),costs=new Map<string,number>();
  for(const log of logs) {const key=`${log.worker_id}/${log.date}`;groups.set(key,[...(groups.get(key)??[]),log]);}
  const histories=new Map<string,PayRate[]>();
  for(const rate of rates)histories.set(rate.worker_id,[...(histories.get(rate.worker_id)??[]),rate]);
  for(const history of histories.values())history.sort((a,b)=>b.effective_from.localeCompare(a.effective_from));
  for(const group of groups.values()) {
    const rate=histories.get(group[0].worker_id)?.find(rate=>rate.effective_from<=group[0].date);
    if(!rate)throw new Error("The agreed price for the working day is missing.");
    const {hoursHundredths,earnedCents}=dayEarnings(group,rate);
    const shares=group.map(log=>{const exact=earnedCents*Math.round(Number(log.hours)*100)/hoursHundredths;
      return {id:log.id,cents:Math.floor(exact),remainder:exact-Math.floor(exact)};});
    let remaining=earnedCents-shares.reduce((sum,share)=>sum+share.cents,0);
    shares.sort((a,b)=>b.remainder-a.remainder||a.id.localeCompare(b.id));
    for(const share of shares) {if(remaining>0){share.cents++;remaining--;}costs.set(share.id,share.cents);}
  }
  return logs.map(log=>({...log,earned_amount:(costs.get(log.id)??0)/100}));
}

// Amounts are rounded per worker/day in cents; a daily wage is counted once
// across all projects and logs on that work date (including overnight shifts).
export function buildWorkerStatement(worker: SettlementWorker, logs: SettlementLog[], payments: WorkerPayment[],
  rates: PayRate[], from = '', to = localToday()): WorkerStatement {
  if ((from && !validDate(from)) || !validDate(to) || (from && from > to)) throw new Error("Check the billing period.");
  const sortedRates = [...rates].sort((a,b) => a.effective_from.localeCompare(b.effective_from));
  const grouped = new Map<string, SettlementLog[]>();
  logs.filter(log => log.date <= to).forEach(log => grouped.set(log.date, [...(grouped.get(log.date) ?? []), log]));
  const entries: SettlementEntry[] = [...grouped].map(([date, dayLogs]) => {
    const rate = [...sortedRates].reverse().find(term => term.effective_from <= date);
    if (!rate) throw new Error("There is no agreed price for this working day.");
    const {hoursHundredths,earnedCents}=dayEarnings(dayLogs,rate);
    return { id: `work-${date}`, date, kind: 'work', description: rate.pay_basis === 'daily' ? "Work - daily wage" : "Work - hourly rate",
      hours: hoursHundredths / 100, earnedCents, paidCents: 0, balanceCents: 0, logs: dayLogs, rate };
  });
  payments.filter(p => !p.cancelled_at && p.payment_date <= to).forEach(payment => entries.push({
    id: payment.id, date: payment.payment_date, kind: payment.kind, description: payment.kind === 'advance' ? "Advance" : "Payment",
    hours: 0, earnedCents: 0, paidCents: Math.round(Number(payment.amount) * 100), balanceCents: 0, logs: [], payment,
  }));
  entries.sort((a,b) => a.date.localeCompare(b.date) || (a.kind === 'work' ? -1 : b.kind === 'work' ? 1 :
    (a.payment?.created_at ?? '').localeCompare(b.payment?.created_at ?? '') || a.id.localeCompare(b.id)));
  let balance = 0, openingCents = 0, earnedCents = 0, paidCents = 0, totalHours = 0, workDays = 0;
  const visible: SettlementEntry[] = [];
  for (const entry of entries) {
    balance += entry.earnedCents - entry.paidCents;
    entry.balanceCents = balance;
    if (from && entry.date < from) { openingCents = balance; continue; }
    earnedCents += entry.earnedCents; paidCents += entry.paidCents; totalHours += entry.hours;
    if (entry.kind === 'work') workDays++;
    visible.push(entry);
  }
  return { worker, from, to, openingCents, earnedCents, paidCents, balanceCents: balance,
    totalHours: Math.round(totalHours * 100) / 100, workDays, entries: visible, rates: sortedRates,
    cancelledPayments: payments.filter(p => p.cancelled_at && p.payment_date <= to && (!from || p.payment_date >= from)) };
}
