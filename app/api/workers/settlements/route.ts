import { NextResponse } from 'next/server';
import { loadSettlementOverview, settlementClient } from '@/lib/worker-settlement-server';
import type { SettlementWorker } from '@/lib/worker-settlement';
export const dynamic='force-dynamic';
export async function GET() {
  try {
    const {client}=await settlementClient();
    const {data,error}=await client.from('workers').select('id,name,is_active,hourly_rate,pay_basis,daily_rate,daily_mode,daily_hours').eq('is_active',true).order('id');
    if(error)throw new Error(error.message);
    return NextResponse.json(await loadSettlementOverview(client,data as SettlementWorker[]),{headers:{'Cache-Control':'private, no-store'}});
  } catch(error) {
    const message=error instanceof Error?error.message:'Pregled nije dostupan.';
    return NextResponse.json({error:message},{status:message==='Prijavi se ponovno.'?401:message.startsWith('Nemaš dozvolu')?403:400});
  }
}
