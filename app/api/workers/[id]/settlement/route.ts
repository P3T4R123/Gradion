import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getPublicAppSettings } from '@/lib/app-settings';
import { changeWorkerSettlement, loadWorkerStatement, settlementClient, SettlementAccessError } from '@/lib/worker-settlement-server';
import { buildWorkerStatementPdf } from '@/lib/worker-statement-pdf';
import { localToday } from '@/lib/worker-settlement';

export const runtime='nodejs';
export const dynamic='force-dynamic';
function failure(error: unknown) {
  const message=error instanceof Error ? error.message : "Calculation is not available. Try again.";
  const status=error instanceof SettlementAccessError ? error.status : 400;
  return NextResponse.json({error:message},{status,headers:{'Cache-Control':'no-store'}});
}
export async function GET(request: NextRequest, props:{params: Promise<{id:string}>}) {
  const params = await props.params;
  try {
    const {client}=await settlementClient();
    const statement=await loadWorkerStatement(client,params.id,request.nextUrl.searchParams.get('from')??'',
      request.nextUrl.searchParams.get('to')||localToday());
    if(request.nextUrl.searchParams.get('format')==='pdf') {
      const settings=await getPublicAppSettings();
      const buffer=await buildWorkerStatementPdf(statement,settings.company_name||settings.app_name||'Gradion');
      const name=statement.worker.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9-]/g,'-').slice(0,70)||'worker';
      return new Response(new Uint8Array(buffer),{headers:{'Content-Type':'application/pdf',
        'Content-Disposition':`attachment; filename="Worker-statement-${name}-${statement.to}.pdf"`,'Cache-Control':'private, no-store'}});
    }
    return NextResponse.json(statement,{headers:{'Cache-Control':'private, no-store'}});
  } catch(error) { return failure(error); }
}
export async function POST(request: NextRequest, props:{params: Promise<{id:string}>}) {
  const params = await props.params;
  try {
    // Authentication and RLS also protect bearer-token requests from the native app.
    const {client,user}=await settlementClient();
    const input=await request.json();
    if(!input || typeof input !== 'object' || Array.isArray(input)) throw new Error("Invalid entry.");
    await changeWorkerSettlement(client,user.id,params.id,input);
    revalidatePath('/workers'); revalidatePath(`/workers/${params.id}`);
    return NextResponse.json({ok:true});
  } catch(error) { return failure(error); }
}
