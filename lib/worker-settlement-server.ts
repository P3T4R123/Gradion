import { createClient, getRequestUser } from '@/lib/supabase/server';
import { allocateWorkLogEarnings, buildWorkerStatement, localToday, payTerms, parseMoney, validDate,
  type PayRate, type SettlementWorker, type WorkerPayment, type SettlementLog } from './worker-settlement';

type Client = Awaited<ReturnType<typeof createClient>>;
export async function loadCostedWorkLogs(client: Client, filters: {projectId?:string;from?:string;to?:string}={}) {
  try {
    const [logs,rates]=await Promise.all([
      allRows<{id:string;worker_id:string;project_id:string;hours:number;date:string}>((start,end)=>client.from('work_logs')
        .select('id,worker_id,project_id,hours,date').is('deleted_at',null).lte('date',localToday()).order('id').range(start,end)),
      allRows<PayRate & {worker_id:string}>((start,end)=>client.from('worker_pay_rates')
        .select('worker_id,effective_from,pay_basis,rate,daily_mode,daily_hours').order('id').range(start,end)),
    ]);
    const data=allocateWorkLogEarnings(logs,rates).filter(log=>(!filters.projectId||log.project_id===filters.projectId)
      &&(!filters.from||log.date>=filters.from)&&(!filters.to||log.date<=filters.to));
    return {data,error:null};
  } catch(error) {return {data:null,error:{message:error instanceof Error?error.message:"Labor cost not available."}};}
}
export async function loadSettlementOverview(client: Client, workers: SettlementWorker[]) {
  const to=localToday();
  const [logs,payments,rates]=await Promise.all([
    allRows<SettlementLog & {worker_id:string}>((start,end)=>client.from('work_logs').select('id,worker_id,date,hours')
      .is('deleted_at',null).lte('date',to).order('id').range(start,end)),
    allRows<WorkerPayment>((start,end)=>client.from('worker_payments').select('*').is('cancelled_at',null)
      .lte('payment_date',to).order('id').range(start,end)),
    allRows<PayRate & {worker_id:string}>((start,end)=>client.from('worker_pay_rates')
      .select('worker_id,effective_from,pay_basis,rate,daily_mode,daily_hours').order('id').range(start,end)),
  ]);
  return workers.filter(worker=>worker.is_active).map(worker=>{
    const statement=buildWorkerStatement(worker,logs.filter(log=>log.worker_id===worker.id),
      payments.filter(p=>p.worker_id===worker.id),rates.filter(rate=>rate.worker_id===worker.id),'',to);
    return {workerId:worker.id,earnedCents:statement.earnedCents,paidCents:statement.paidCents,balanceCents:statement.balanceCents};
  });
}
export class SettlementAccessError extends Error {
  constructor(message: string, readonly status: 401 | 403) {
    super(message);
  }
}

export async function settlementClient() {
  const client = await createClient();
  const { data: { user } } = await getRequestUser(client);
  if (!user) throw new SettlementAccessError("Sign in again.", 401);
  const { data: profile } = await client.from('profiles').select('role,is_active').eq('id',user.id).single();
  if (!profile?.is_active || !['admin','voditelj'].includes(profile.role)) throw new SettlementAccessError("You do not have permission to view worker payments.", 403);
  return { client, user };
}

// Supabase defaults to 1,000 rows. A balance must include the whole history.
async function allRows<T>(query: (start: number, end: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (let start=0;;start+=500) {
    const result = await query(start,start+499);
    if (result.error) throw new Error(result.error.message);
    const page = result.data ?? [];
    rows.push(...page as T[]);
    if (page.length < 500) return rows;
  }
}
export async function loadWorkerStatement(client: Client, workerId: string, from = '', to = localToday()) {
  if ((from && !validDate(from)) || !validDate(to) || (from && from > to)) throw new Error("Check the billing period.");
  const { data: worker, error } = await client.from('workers')
    .select('id,name,is_active,hourly_rate,pay_basis,daily_rate,daily_mode,daily_hours').eq('id',workerId).single();
  if (error || !worker) throw new Error("Worker not found.");
  const [rawLogs, payments, rates] = await Promise.all([
    allRows<SettlementLog & { projects: {name:string} | {name:string}[] | null }>((start,end) => client.from('work_logs')
      .select('id,date,hours,start_time,end_time,note,projects(name)').eq('worker_id',workerId).is('deleted_at',null)
      .lte('date',to).order('date').order('id').range(start,end)),
    allRows<WorkerPayment>((start,end) => client.from('worker_payments').select('*').eq('worker_id',workerId)
      .lte('payment_date',to).order('payment_date').order('id').range(start,end)),
    allRows<PayRate>((start,end) => client.from('worker_pay_rates').select('effective_from,pay_basis,rate,daily_mode,daily_hours')
      .eq('worker_id',workerId).order('effective_from').range(start,end)),
  ]);
  const logs = rawLogs.map(log => ({ ...log, project_name: (Array.isArray(log.projects) ? log.projects[0] : log.projects)?.name ?? "Site" }));
  return buildWorkerStatement(worker as SettlementWorker,logs,payments,rates,from,to);
}

export async function changeWorkerSettlement(client: Client, userId: string, workerId: string, input: Record<string,unknown>) {
  if (input.action === 'payment') {
    const date = String(input.payment_date ?? '');
    if (!validDate(date) || date > localToday()) throw new Error("The payment must have an actual date, no later than today.");
    const amount = parseMoney(input.amount,true);
    if (!['payment','advance'].includes(String(input.kind))) throw new Error("Choose payment or advance payment.");
    const note = String(input.note ?? '').trim();
    const requestId = String(input.request_id ?? '');
    if (note.length > 500 || !/^[a-zA-Z0-9-]{8,100}$/.test(requestId)) throw new Error("Check the note and try again.");
    const { data, error } = await client.from('worker_payments').upsert({ worker_id:workerId, payment_date:date, amount,
      kind:input.kind, note, request_id:requestId, created_by:userId },{ onConflict:'request_id', ignoreDuplicates:true }).select('id');
    if (error) throw new Error(error.message);
    if (!data?.length) {
      // A response can be lost after a successful insert. Accept identical retries,
      // but never report a changed amount/date as saved under the previous key.
      const {data:existing,error:receiptError}=await client.from('worker_payments')
        .select('worker_id,payment_date,amount,kind,note,cancelled_at').eq('request_id',requestId).single();
      if(receiptError) throw new Error("Check the payout overview before re-entering.");
      if(!existing || existing.cancelled_at || existing.worker_id!==workerId || existing.payment_date!==date
        || Math.round(Number(existing.amount)*100)!==Math.round(amount*100) || existing.kind!==input.kind || existing.note!==note) {
        throw new Error("A payment has already been recorded with this request ID and different details. Refresh the statement before recording a new payment.");
      }
    }
  } else if (input.action === 'rate') {
    const date = String(input.effective_from ?? '');
    if (!validDate(date) || date > localToday()) throw new Error("Choose the start date of the application, today at the latest.");
    const { error } = await client.from('workers').update({ ...payTerms(input), pay_effective_from:date }).eq('id',workerId);
    if (error) throw new Error(error.message);
  } else if (input.action === 'void') {
    const reason = String(input.reason ?? '').trim();
    if (!reason || reason.length > 500) throw new Error("Enter the reason for canceling the payment.");
    const { data, error } = await client.from('worker_payments').update({ cancelled_at:new Date().toISOString(),
      cancelled_by:userId, cancellation_reason:reason }).eq('worker_id',workerId).eq('id',String(input.payment_id))
      .is('cancelled_at',null).select('id');
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("Payment already canceled or not found.");
  } else throw new Error('Nepoznata radnja.');
}
