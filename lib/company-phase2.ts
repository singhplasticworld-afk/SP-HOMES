import {distributorOwns,check,field,type Actor,type Order,type Rec,type Shop,type CompanyProduct} from "./company-sales";
import {indiaDate} from "./sfa";
export type MoveKind="accept"|"deliver"|"cancel"|"return";
export type Move={id:string;kind:"move";orderId:string;salesmanId:string;distributorId:string;at:number;action:MoveKind;lines:{index:number;pcs:number}[];note:string;by:"admin"|"distributor"};
export type Review="Pending"|"Approved"|"Rejected";
export type Expense={id:string;kind:"expense";salesmanId:string;date:string;at:number;category:string;amount:number;receipt:string;note:string;status:Review;approvedAmount?:number;reviewNote?:string;reviewAt?:number};
export type Leave={id:string;kind:"leave";salesmanId:string;from:string;to:string;at:number;category:string;note:string;status:Review;reviewNote?:string;reviewAt?:number};
export type Phase2Record=Move|Expense|Leave;
export type Phase2Data={moves:Move[];expenses:Expense[];leaves:Leave[]};
export const emptyPhase2:Phase2Data={moves:[],expenses:[],leaves:[]};
export const expenseTypes=["Travel (extra)","Food (extra)","Lodging","Parking / toll","Other"];
export const leaveTypes=["Casual","Sick","Planned","Other"];
export const validDate=(s:unknown):s is string=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const int=(v:unknown,lo:number,hi:number)=>{check(typeof v==="number"&&Number.isInteger(v)&&v>=lo&&v<=hi,"Invalid quantity or amount.");return v};
export function phase2View(rows:Phase2Record[],actor:Actor):Phase2Data{
 const scoped=rows.filter(r=>actor.mode==="admin"||(actor.mode==="employee"?r.salesmanId===actor.employee.id:r.kind==="move"&&distributorOwns(actor,r.distributorId)));
 return {moves:scoped.filter((r):r is Move=>r.kind==="move"),expenses:scoped.filter((r):r is Expense=>r.kind==="expense"),leaves:scoped.filter((r):r is Leave=>r.kind==="leave")};
}
export function fulfilment(o:Order,moves:Move[]){
 const events=moves.filter(m=>m.orderId===o.id).sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));
 const lines=o.lines.map((l,index)=>({index,ordered:l.pcs,delivered:0,cancelled:0,returned:0,pending:l.pcs,net:0}));
 // Historical finalized orders retain their original meaning until a new return is recorded.
 if(!events.some(m=>m.action!=="return")){
  if(o.status==="Completed")for(const l of lines)l.delivered=l.ordered;
  if(o.status==="Cancelled")for(const l of lines)l.cancelled=l.ordered;
 }
 // A first return on a legacy completed order starts from its fully delivered baseline.
 for(const m of events)for(const a of m.lines){const l=lines[a.index];if(!l)continue;if(m.action==="deliver")l.delivered+=a.pcs;if(m.action==="cancel")l.cancelled+=a.pcs;if(m.action==="return")l.returned+=a.pcs}
 for(const l of lines){l.pending=l.ordered-l.delivered-l.cancelled;l.net=l.delivered-l.returned}
 const total=(k:"ordered"|"delivered"|"cancelled"|"returned"|"pending"|"net")=>lines.reduce((s,l)=>s+l[k],0);
 const ordered=total("ordered"),delivered=total("delivered"),cancelled=total("cancelled"),returned=total("returned"),pending=total("pending"),net=total("net");
 const accepted=events.some(m=>m.action==="accept"||m.action==="deliver")||o.status==="Completed";
 const status=cancelled===ordered?"Cancelled":pending===0?(delivered===ordered?"Fully delivered":"Closed / part cancelled"):delivered>0?"Partially delivered":cancelled>0?"Partially cancelled":accepted?"Accepted":"Booked";
 const value=(k:"delivered"|"cancelled"|"returned"|"pending"|"net")=>o.lines.reduce((s,l,i)=>s+Math.round(l.totalPaise*lines[i][k]/l.pcs),0);
 return {lines,events,status,accepted,ordered,delivered,cancelled,returned,pending,net,deliveredValue:value("delivered"),cancelledValue:value("cancelled"),returnedValue:value("returned"),pendingValue:value("pending"),netValue:value("net")};
}
export function applyPhase2(rows:Phase2Record[],records:Rec[],actor:Actor,a:any,now=Date.now()):{record:Phase2Record;order?:Order;duplicate?:boolean}{
 check(typeof a.requestId==="string"&&/^[a-f0-9-]{36}$/i.test(a.requestId),"Invalid request ID.");
 const today=indiaDate(now),employee=actor.mode==="employee"?actor.employee:undefined;
 const owner=actor.mode==="admin"?"admin":actor.mode==="employee"?"employee:"+actor.employee.id:"distributor:"+actor.distributorId;
 const id=owner+":"+a.requestId;
 const prior=rows.find(r=>r.id===id);
 if(prior){return {record:prior,duplicate:true}}
 if(a.action==="move"){
  check(actor.mode!=="employee","Admin or distributor approval required.");
  const o=records.find((r):r is Order=>r.kind==="order"&&r.id===a.orderId);check(o&&(actor.mode==="admin"||distributorOwns(actor,o.distributorId)),"Order unavailable.");
  const f=fulfilment(o,rows.filter((r):r is Move=>r.kind==="move"));
  const action=a.move as MoveKind;check(["accept","deliver","cancel","return"].includes(action),"Select fulfilment action.");
  const note=field(a.note,500,action==="cancel"||action==="return");
  let lines:Move["lines"]=[];
  if(action==="accept"){check(!f.accepted&&f.pending>0&&o.status==="Booked","Order already accepted or closed.");}
  else{
   if(action==="deliver")check(f.accepted&&f.pending>0,"Accept the order before delivery.");
   if(action==="cancel")check(f.pending>0,"No remaining pieces to cancel.");
   if(action==="return")check(f.net>0,"No delivered pieces available to return.");
   check(Array.isArray(a.lines)&&a.lines.length>0&&a.lines.length<=o.lines.length,"Select item-colour quantities.");
   const used=new Set<number>();
   lines=a.lines.map((x:any)=>{const index=int(x.index,0,o.lines.length-1);check(!used.has(index),"Duplicate line.");used.add(index);return {index,pcs:int(x.pcs,1,action==="return"?f.lines[index].net:f.lines[index].pending)}});
  }
  const record:Move={id,kind:"move",orderId:o.id,salesmanId:o.salesmanId,distributorId:o.distributorId,at:now,action,lines,note,by:actor.mode};
  const next=fulfilment(o,[...rows.filter((r):r is Move=>r.kind==="move"),record]);
  // Only an explicit user fulfilment action can change the base order; line prices and payroll never change.
  const order:Order={...o,fulfilmentManaged:true};
  if(next.cancelled===next.ordered)order.status="Cancelled";
  else if(next.delivered===next.ordered){order.status="Completed";order.completedAt=o.completedAt||now}
  return {record,order};
 }
 if(a.action==="expense"||a.action==="leave"){
  check(employee?.status==="active","Company salesman login required.");
  const note=field(a.note,500);
  if(a.action==="expense"){
   check(validDate(a.date)&&a.date<=today,"Select a valid expense date up to today.");
   check(expenseTypes.includes(a.category),"Select expense category.");
   return {record:{id,kind:"expense",salesmanId:employee.id,date:a.date,at:now,category:a.category,amount:int(a.amount,1,100000000),receipt:field(a.receipt,120,false),note,status:"Pending"}};
  }
  check(validDate(a.from)&&validDate(a.to)&&a.from>=today&&a.to>=a.from&&(Date.parse(a.to)-Date.parse(a.from))/86400000<=90,"Select today/future leave dates (up to 91 days).");
  check(leaveTypes.includes(a.category),"Select leave type.");
  check(!rows.some(r=>r.kind==="leave"&&r.salesmanId===employee.id&&r.status!=="Rejected"&&r.from<=a.to&&r.to>=a.from),"Leave dates overlap an existing request.");
  check(!records.some(r=>r.kind==="duty"&&r.salesmanId===employee.id&&r.date>=a.from&&r.date<=a.to),"Attendance already exists during this leave period.");
  return {record:{id,kind:"leave",salesmanId:employee.id,from:a.from,to:a.to,at:now,category:a.category,note,status:"Pending"}};
 }
 if(a.action==="review"){
  check(actor.mode==="admin","Admin login required.");
  const r=rows.find((r):r is Expense|Leave=>r.id===a.id&&r.kind!=="move");check(r,"Request unavailable.");
  check(a.status==="Approved"||a.status==="Rejected","Choose review outcome.");
  if(r.status!=="Pending"){check(r.status===a.status,"Request already reviewed.");return {record:r,duplicate:true}}
  const reviewNote=field(a.note,500,a.status==="Rejected");
  if(r.kind==="leave"&&a.status==="Approved")check(!records.some(x=>x.kind==="duty"&&x.salesmanId===r.salesmanId&&x.date>=r.from&&x.date<=r.to),"Attendance exists during this leave period.");
  return {record:{...r,status:a.status,reviewAt:now,reviewNote,...(r.kind==="expense"?{approvedAmount:a.status==="Approved"?int(a.approvedAmount,1,r.amount):0}:{})}};
 }
 throw Error("Invalid Phase 2 action.");
}
// Recommendations are derived exclusively from scoped order history and current item master.
export function repeatOptions(orders:Order[],retailerId:string,products:CompanyProduct[]){
 const recent=orders.filter(o=>o.retailerId===retailerId&&o.status!=="Cancelled").sort((a,b)=>b.at-a.at);
 const latest=recent[0];
 const repeat=latest?.lines.filter(l=>products.some(p=>p.code===l.code&&p.dealerRate&&p.colors.includes(l.color))).map(l=>({code:l.code,color:l.color,pcs:l.pcs}))||[];
 const frequency=new Map<string,{code:string;color:string;count:number;pcs:number}>();
 for(const o of recent){for(const l of o.lines){if(!products.some(p=>p.code===l.code&&p.dealerRate&&p.colors.includes(l.color)))continue;const k=l.code+"|"+l.color;const x=frequency.get(k)||{code:l.code,color:l.color,count:0,pcs:l.pcs};x.count++;frequency.set(k,x)}}
 return {latest,repeat,recommendations:[...frequency.values()].sort((a,b)=>b.count-a.count).slice(0,8),omitted:(latest?.lines.length||0)-repeat.length};
}
