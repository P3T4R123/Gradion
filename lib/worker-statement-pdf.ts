import PDFDocument from 'pdfkit/js/pdfkit.standalone';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { balanceLabel, settlementMoney, type WorkerStatement } from './worker-settlement';

const date = (value: string) => value.split('-').reverse().join('.');
export function buildWorkerStatementPdf(statement: WorkerStatement, company: string) {
  return new Promise<Buffer>((resolve,reject) => {
    const doc = new PDFDocument({ size:'A4', margin:40, bufferPages:true });
    const chunks: Buffer[] = [];
    doc.on('data',chunk => chunks.push(chunk)); doc.on('error',reject);
    doc.on('end',() => resolve(Buffer.concat(chunks)));
    doc.registerFont('Regular',readFileSync(path.join(process.cwd(),'public/fonts/NotoSans-Regular.ttf')));
    doc.registerFont('Bold',readFileSync(path.join(process.cwd(),'public/fonts/NotoSans-Bold.ttf')));
    const left=40, width=515, bottom=doc.page.height-60;
    const text = (value:string,x:number,y:number,w:number,size=9,bold=false,align:'left'|'right'='left') => {
      doc.font(bold?'Bold':'Regular').fontSize(size).fillColor('#182b32').text(value.replace(/[\u2010-\u2015\u2212]/g,'-'),x,y,{width:w,align});
    };
    text(company,left,40,width,11,true);
    text("CALCULATION OF WORK AND PAYMENTS",left,70,width,20,true);
    text(statement.worker.name,left,105,width,15,true);
    text(`${statement.from ? date(statement.from) : "From the beginning of records"} - ${date(statement.to)} | EUR`,left,132,width,9);
    doc.roundedRect(left,157,width,76,6).fill('#eef5f1');
    text("EARNED IN THE PERIOD",52,169,157,8);
    text(settlementMoney(statement.earnedCents),52,186,157,16,true);
    text("PAID ON PERIOD",224,169,157,8);
    text(settlementMoney(statement.paidCents),224,186,157,16,true);
    text('SALDO NA KRAJU',396,169,147,8);
    text(settlementMoney(statement.balanceCents),396,186,147,16,true);
    text(`${balanceLabel(statement.balanceCents)}: ${settlementMoney(Math.abs(statement.balanceCents))}`,left,244,width,11,true);
    text(`Starting Balance: ${settlementMoney(statement.openingCents)} |  ${statement.workDays} weekdays |  ${statement.totalHours.toLocaleString('en-GB')} hours`,left,265,width,9);
    let y=299;
    const header=() => {
      doc.rect(left,y,width,25).fill('#182b32');
      ["DATE / WORK AND PAYMENTS","EARNED","PAID",'SALDO'].forEach((label,i) => {
        const x=[46,322,400,479][i],w=[263,70,70,70][i];
        doc.font('Bold').fontSize(8).fillColor('#ffffff').text(label,x,y+7,{width:w,align:i?'right':'left'});
      });
      y+=25;
    };
    const nextPage=() => { doc.addPage(); y=40; text(` ${statement.worker.name} | Calculation of work and payment`,left,y,width,11,true); y+=30; header(); };
    header();
    const row=(description:string,earned:string,paid:string,balance:string) => {
      doc.font('Regular').fontSize(9);
      const h=Math.max(39,doc.heightOfString(description,{width:263})+17,
        ...[earned,paid,balance].map(v=>doc.heightOfString(v,{width:70})+17));
      if(y+h>bottom) nextPage();
      text(description,46,y+8,263); text(earned,322,y+8,70,9,false,'right');
      text(paid,400,y+8,70,9,false,'right'); text(balance,479,y+8,70,9,true,'right');
      y+=h; doc.moveTo(left,y).lineTo(left+width,y).strokeColor('#d6e1db').lineWidth(.5).stroke();
    };
    row("Balance carried forward before the period",'-','-',settlementMoney(statement.openingCents));
    for (const entry of statement.entries) {
      let description=`${date(entry.date)} | ${entry.description}`;
      if(entry.kind==='work') {
        description+=` | ${entry.hours.toLocaleString('en-GB')} h`;
        const rate=entry.rate!;
        description+=`\n${settlementMoney(Math.round(Number(rate.rate)*100))} / ${rate.pay_basis==='hourly'?"hour":rate.daily_mode==='full'?"day":`${rate.daily_hours} h (razmjerno)`}`;
        for(const log of entry.logs) {
          const start=log.start_time?.slice(0,5),end=log.end_time?.slice(0,5);
          description+=`\n${log.project_name.slice(0,120)}: ${start&&end?`${start} - ${end}${end<start?' (+1 day)':''} | `:''}${Number(log.hours).toLocaleString('en-GB')} h`;
          if(log.note) description+=` | ${log.note.slice(0,180)}`;
        }
      } else if(entry.payment?.note) description+=`\n${entry.payment.note}`;
      // Split exceptionally long days/notes into continuation rows, never clip a page.
      const lines=description.split('\n');
      let block=''; const blocks:string[]=[];
      for(const line of lines) {
        const candidate=block?`${block}\n${line}`:line;
        doc.font('Regular').fontSize(9);
        if(block && doc.heightOfString(candidate,{width:263})>500) { blocks.push(block); block=line; }
        else block=candidate;
      }
      if(block) blocks.push(block);
      blocks.forEach((part,index) => row(index?`Nastavak | ${part}`:part,index?'-':entry.earnedCents?settlementMoney(entry.earnedCents):'-',
        index?'-':entry.paidCents?settlementMoney(entry.paidCents):'-',index?'-':settlementMoney(entry.balanceCents)));
    }
    if(!statement.entries.length) row("No work or payments in the selected period.",'-','-',settlementMoney(statement.balanceCents));
    const range=doc.bufferedPageRange();
    for(let page=0;page<range.count;page++) {
      doc.switchToPage(page); text(` ${company} | Records of agreed work and payments`,left,doc.page.height-52,420,7);
      text(`${page+1} / ${range.count}`,480,doc.page.height-52,75,7,false,'right');
    }
    doc.end();
  });
}
