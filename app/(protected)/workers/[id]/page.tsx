import Link from 'next/link';
import { WorkerSettlement } from '@/components/worker-settlement';
import { loadWorkerStatement, settlementClient } from '@/lib/worker-settlement-server';
import { requireAdmin } from '@/lib/auth';

export default async function WorkerDetail(props:{params: Promise<{id:string}>}) {
  const params = await props.params;
  await requireAdmin();
  const {client}=await settlementClient();
  const statement=await loadWorkerStatement(client,params.id);
  return <section className="space-y-4"><Link className="button secondary" href="/workers">← All workers</Link><WorkerSettlement initial={statement} /></section>;
}
