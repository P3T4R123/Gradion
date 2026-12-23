const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const filename = path.resolve(__dirname, '../../lib/worker-settlement.ts');
const source = ts.transpileModule(fs.readFileSync(filename,'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const loaded = new Module(filename,module); loaded._compile(source,filename);
const { allocateWorkLogEarnings, buildWorkerStatement, parseMoney, payTerms, validDate } = loaded.exports;
const worker={id:'w',name:'Radnik',is_active:true,hourly_rate:10,pay_basis:'hourly',daily_rate:0,daily_mode:'full',daily_hours:8};
const rate=(pay_basis='hourly',value=10,effective_from='1900-01-01',daily_mode='full',daily_hours=8)=>({effective_from,pay_basis,rate:value,daily_mode,daily_hours});
const log=(date,hours,id=date)=>({id,date,hours,project_name:'Projekt',start_time:null,end_time:null,note:null});
const payment=(date,amount,kind='payment',cancelled_at=null)=>({id:date,worker_id:'w',payment_date:date,amount,kind,note:'',created_at:`${date}T00:00:00Z`,cancelled_at,cancellation_reason:null});

test('hourly work is rounded in cents per day and uses the rate valid on each date',()=>{
 const result=buildWorkerStatement(worker,[log('2026-09-30',7.25),log('2026-10-01',3.33,'a'),log('2026-10-01',4.67,'b')],[],[rate(),rate('hourly',12,'2026-10-01')],'','2026-10-07');
 assert.equal(result.earnedCents,7250+9600);assert.equal(result.workDays,2);assert.equal(result.totalHours,15.25);
});
test('full daily wage counts once across split work on two projects, even for a shorter day',()=>{
 const result=buildWorkerStatement(worker,[log('2026-10-01',3,'project-a'),log('2026-10-01',5,'project-b'),log('2026-10-02',1)],[],[rate('daily',80)],'','2026-10-07');
 assert.equal(result.earnedCents,16000);assert.equal(result.workDays,2);
});
test('proportional daily wage respects agreed normal day length',()=>{
 const result=buildWorkerStatement(worker,[log('2026-10-01',3),log('2026-10-02',9)],[],[rate('daily',90,'1900-01-01','proportional',9)],'','2026-10-07');
 assert.equal(result.entries[0].earnedCents,3000);assert.equal(result.earnedCents,12000);
});
test('advance before work is carried into a filtered period and only deducted once',()=>{
 const result=buildWorkerStatement(worker,[log('2026-10-01',8)], [payment('2026-09-29',200,'advance'),payment('2026-10-02',30)], [rate()], '2026-10-01','2026-10-07');
 assert.equal(result.openingCents,-20000);assert.equal(result.earnedCents,8000);assert.equal(result.paidCents,3000);assert.equal(result.balanceCents,-15000);
 assert.equal(result.entries[0].balanceCents,-12000);
});
test('cancelled payments and future work/payments do not enter the balance',()=>{
 const result=buildWorkerStatement(worker,[log('2026-10-01',8),log('2026-10-10',8)], [payment('2026-10-01',20,'payment','2026-10-03T12:00:00Z'),payment('2026-10-10',100)], [rate()], '', '2026-10-07');
 assert.equal(result.balanceCents,8000);assert.equal(result.paidCents,0);assert.equal(result.cancelledPayments.length,1);
});
test('empty period preserves opening balance; exact payment settles to zero',()=>{
 const payments=[payment('2026-09-30',80)];
 const result=buildWorkerStatement(worker,[log('2026-09-30',8)],payments,[rate()],'2026-10-01','2026-10-07');
 assert.equal(result.balanceCents,0);assert.equal(result.entries.length,0);
});
test('large histories keep every work log',()=>{
 const result=buildWorkerStatement(worker,Array.from({length:1501},(_,i)=>log('2026-10-01',1,String(i))),[],[rate()],'','2026-10-07');
 assert.equal(result.totalHours,1501);assert.equal(result.earnedCents,1501000);
});
test('money, calendar dates, and reversed ranges are validated',()=>{
 assert.equal(parseMoney('123,45',true),123.45);
 for(const value of ['0','-1','NaN','1.234','1e3',''])assert.throws(()=>parseMoney(value,true));
 assert.equal(validDate('2026-02-30'),false);assert.equal(validDate('2024-02-29'),true);
 assert.throws(()=>buildWorkerStatement(worker,[],[],[rate()],'2026-10-07','2026-10-01'));
 assert.throws(()=>payTerms({pay_basis:'daily',rate:80,daily_hours:0}));
 assert.throws(()=>buildWorkerStatement(worker,[log('2026-10-01',8)],[],[],'','2026-10-07'));
});
test('project cost allocation counts one daily wage and preserves every cent',()=>{
 const logs=[{id:'a',worker_id:'w',date:'2026-10-01',hours:3},{id:'b',worker_id:'w',date:'2026-10-01',hours:5}];
 const costs=allocateWorkLogEarnings(logs,[{...rate('daily',80),worker_id:'w'}]);
 assert.deepEqual(costs.map(row=>row.earned_amount),[30,50]);
 const thirds=allocateWorkLogEarnings(['c','a','b'].map(id=>({id,worker_id:'w',date:'2026-10-01',hours:1})),[{...rate('daily',.01),worker_id:'w'}]);
 assert.equal(thirds.reduce((sum,row)=>sum+Math.round(row.earned_amount*100),0),1);
 assert.equal(thirds.find(row=>row.id==='a').earned_amount,.01);
});

const serverFile=path.resolve(__dirname,'../../lib/worker-settlement-server.ts');
const serverModule=new Module(serverFile,module);
serverModule.require=name=>name==='@/lib/supabase/server'?{}:name==='./worker-settlement'?loaded.exports:module.require(name);
serverModule._compile(ts.transpileModule(fs.readFileSync(serverFile,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,serverFile);
function fakeClient(tables) {
 const requests=[];
 return {requests,from(table){const filters=[];const query={
  select(){return query},order(){return query},eq(field,value){filters.push(row=>row[field]===value);return query},
  is(field,value){filters.push(row=>(row[field]??null)===value);return query},lte(field,value){filters.push(row=>row[field]<=value);return query},
  single(){return Promise.resolve({data:tables[table].filter(row=>filters.every(f=>f(row)))[0],error:null})},
  range(start,end){requests.push({table,start,end});return Promise.resolve({data:tables[table].filter(row=>filters.every(f=>f(row))).slice(start,end+1),error:null})},
 };return query;}};
}
test('server statement paginates beyond Supabase row limit and retains opening advances',async()=>{
 const client=fakeClient({workers:[worker],work_logs:Array.from({length:1501},(_,i)=>({...log('2026-10-01',1,String(i)),worker_id:'w',projects:{name:'Projekt'}})),
  worker_pay_rates:[{...rate(),worker_id:'w'}],worker_payments:[payment('2026-09-29',200,'advance')]});
 const result=await serverModule.exports.loadWorkerStatement(client,'w','2026-10-01','2026-10-07');
 assert.equal(result.earnedCents,1501000);assert.equal(result.balanceCents,1481000);assert.equal(result.openingCents,-20000);
 assert.equal(client.requests.filter(r=>r.table==='work_logs').length,4);
});
test('overview excludes archived debts and advances while retaining individual archived statements',async()=>{
 const workers=[worker,{...worker,id:'active-advance'}, {...worker,id:'archived-debt',is_active:false}, {...worker,id:'archived-advance',is_active:false}];
 const client=fakeClient({workers,work_logs:[{...log('2026-10-01',8,'active-work'),worker_id:'w'},
  {...log('2026-10-01',10,'archived-work'),worker_id:'archived-debt'}],
  worker_pay_rates:workers.map(w=>({...rate(),worker_id:w.id})),
  worker_payments:[{...payment('2026-10-01',20,'advance'),worker_id:'active-advance'},
   {...payment('2026-10-01',200,'advance'),worker_id:'archived-advance'}]});
 const overview=await serverModule.exports.loadSettlementOverview(client,workers);
 assert.deepEqual(overview.map(row=>row.workerId),['w','active-advance']);
 assert.equal(overview.reduce((sum,row)=>sum+Math.max(0,row.balanceCents),0),8000);
 assert.equal(overview.reduce((sum,row)=>sum+Math.max(0,-row.balanceCents),0),2000);
 const archived=await serverModule.exports.loadWorkerStatement(client,'archived-debt','','2026-10-07');
 assert.equal(archived.balanceCents,10000);
 const empty=await serverModule.exports.loadSettlementOverview(client,workers.map(w=>({...w,is_active:false})));
 assert.deepEqual(empty,[]);
});

test('project-specific costs allocate a daily wage using all projects before filtering',async()=>{
 const client=fakeClient({work_logs:[{...log('2026-10-01',3,'a'),worker_id:'w',project_id:'p1'},
  {...log('2026-10-01',5,'b'),worker_id:'w',project_id:'p2'}],worker_pay_rates:[{...rate('daily',80),worker_id:'w'}]});
 const result=await serverModule.exports.loadCostedWorkLogs(client,{projectId:'p1'});
 assert.equal(result.error,null);assert.equal(result.data.length,1);assert.equal(result.data[0].earned_amount,30);
});
test('a lost payment response allows identical retry but rejects changed amount under the same request key',async()=>{
 const existing={worker_id:'w',payment_date:'2026-10-01',amount:50,kind:'advance',note:'Gotovina',cancelled_at:null};
 const query={upsert(){return {select:async()=>({data:[],error:null})}},select(){return query},eq(){return query},single:async()=>({data:existing,error:null})};
 const client={from:()=>query};const input={action:'payment',payment_date:'2026-10-01',amount:50,kind:'advance',note:'Gotovina',request_id:'payment-retry-123'};
 await serverModule.exports.changeWorkerSettlement(client,'u','w',input);
 await assert.rejects(()=>serverModule.exports.changeWorkerSettlement(client,'u','w',{...input,amount:60}),/A payment has already been recorded with this request ID and different details/);
});
