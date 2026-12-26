export type GPS={lat:number;lon:number;accuracy:number};
export type Salesman={id:string;distributorId:string;username:string;name:string;phone:string;territory:string;status:string};
export type Retailer={id:string;distributorId:string;kind:"retailer";name:string;phone:string;city:string;address:string;createdBy:string;at:number;gps?:GPS};
export type Shift={id:string;distributorId:string;kind:"shift";salesmanId:string;date:string;at:number;start:GPS;startKm?:number;end?:GPS;endAt?:number;endKm?:number;consent:true};
export type Visit={id:string;distributorId:string;kind:"visit";salesmanId:string;shiftId:string;retailerId:string;date:string;at:number;start:GPS;end?:GPS;endAt?:number;outcome?:string;notes?:string;shopDistanceKm?:number};
export type SaleLine={code:string;name:string;color:string;pack:number;bdl:number;pcs:number;ratePaise:number;totalPaise:number};
export type Sale={id:string;distributorId:string;kind:"sale";salesmanId:string;shiftId:string;visitId:string;retailerId:string;date:string;at:number;lines:SaleLine[];totalPaise:number;status:"Booked"|"Completed"|"Cancelled";completedAt?:number;completedDate?:string;note:string;requestId:string};
export type Payment={id:string;distributorId:string;kind:"payment";salesmanId:string;shiftId:string;visitId:string;retailerId:string;date:string;at:number;amountPaise:number;method:string;reference:string;requestId:string};
export type SfaRecord=Retailer|Shift|Visit|Sale|Payment;
export type SfaProduct={code:string;name:string;pack:number;colors:string[];photo?:string;photoNote?:string};
export type SfaActor={mode:"manager"|"salesman";distributorId:string;salesmanId?:string};
export const indiaDate=(ts=Date.now())=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(ts));
const check=(v:unknown,m:string)=>{if(!v)throw Error(m)};
const str=(v:unknown,max:number,required=true)=>{const s=typeof v==="string"?v.trim():"";check((!required||s.length>0)&&s.length<=max,"Enter valid field (maximum "+max+" characters).");return s};
export function gps(v:any):GPS{
 check(v&&typeof v.lat==="number"&&typeof v.lon==="number"&&typeof v.accuracy==="number"&&Number.isFinite(v.lat)&&Math.abs(v.lat)<=90&&Number.isFinite(v.lon)&&Math.abs(v.lon)<=180&&Number.isFinite(v.accuracy)&&v.accuracy>=0&&v.accuracy<=2000,"GPS location unavailable or inaccurate. Move to an open area and try again.");
 return {lat:v.lat,lon:v.lon,accuracy:v.accuracy};
}
export function km(a:GPS,b:GPS){const r=Math.PI/180,dlat=(b.lat-a.lat)*r,dlon=(b.lon-a.lon)*r;const x=Math.sin(dlat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dlon/2)**2;return 6371*2*Math.asin(Math.min(1,Math.sqrt(x)));}
const odometer=(v:any)=>{if(v===undefined||v===null||v==="")return undefined;const n=Number(v);check(Number.isFinite(n)&&n>=0&&n<=10000000,"Enter valid odometer reading.");return n;};
const paise=(v:any)=>{const n=Number(v),p=Math.round(n*100);check(Number.isFinite(n)&&p>0&&p<=100000000&&Math.abs(n*100-p)<.000001,"Enter a positive amount with maximum two decimal places.");return p;};
const requestId=(v:any)=>{check(typeof v==="string"&&/^[0-9a-f-]{36}$/i.test(v),"Invalid request ID.");return v as string;};
export function applySfa(records:SfaRecord[],actor:SfaActor,a:any,products:SfaProduct[],now=Date.now()):SfaRecord[]{
 check(records.every(r=>r.distributorId===actor.distributorId),"Invalid distributor scope.");
 const result=structuredClone(records),base={id:crypto.randomUUID(),distributorId:actor.distributorId,at:now},date=indiaDate(now);
 const retailers=result.filter((r):r is Retailer=>r.kind==="retailer");
 const sales=result.filter((r):r is Sale=>r.kind==="sale");
 const salesmanId=actor.salesmanId||"";
 const shifts=result.filter((r):r is Shift=>r.kind==="shift"&&r.salesmanId===salesmanId);
 const shift=shifts.find(s=>!s.endAt);
 const visits=result.filter((r):r is Visit=>r.kind==="visit"&&r.salesmanId===salesmanId);
 const visit=visits.find(v=>!v.endAt);
 const seller=()=>{check(actor.mode==="salesman"&&salesmanId,"Salesman login required.");};
 const working=()=>{seller();check(shift,"Start duty first.");return shift!;};
 const visiting=()=>{const s=working();check(visit&&visit.shiftId===s.id,"Check in to a store first.");return visit!;};
 const retailer=(id:any)=>{const r=retailers.find(x=>x.id===id);check(r,"Select a retailer in this distributor.");return r!;};
 switch(a.action){
 case "retailer":{
  if(actor.mode==="salesman")working();
  const name=str(a.name,150),phone=str(a.phone,30),city=str(a.city,100),address=str(a.address,300);
  check(!retailers.some(r=>r.name.toLowerCase()===name.toLowerCase()&&r.phone===phone),"Retailer already exists.");
  result.push({...base,kind:"retailer",name,phone,city,address,createdBy:salesmanId||"manager",...(a.gps?{gps:gps(a.gps)}:{})});break;}
 case "start":{
  seller();check(!shift,"A duty session is already open.");check(a.consent===true,"Confirm working-hours GPS notice.");
  result.push({...base,kind:"shift",salesmanId,date,start:gps(a.gps),startKm:odometer(a.odometer),consent:true});break;}
 case "end":{
  const s=working();check(!visit,"Check out of the store before ending duty.");
  const endKm=odometer(a.odometer);check((s.startKm===undefined)===(endKm===undefined),"Enter an end odometer reading only if a start reading was recorded.");
  if(endKm!==undefined)check(endKm>=s.startKm!,"End odometer cannot be less than start.");
  Object.assign(s,{end:gps(a.gps),endAt:now,endKm});break;}
 case "checkin":{
  const s=working(),r=retailer(a.retailerId);check(!visit,"Check out of the current store first.");
  const start=gps(a.gps);result.push({...base,kind:"visit",salesmanId,shiftId:s.id,retailerId:r.id,date, start,...(r.gps?{shopDistanceKm:km(start,r.gps)}:{})});break;}
 case "checkout":{
  const v=visiting();const end=gps(a.gps);
  const order=sales.some(o=>o.visitId===v.id&&o.status!=="Cancelled");
  const outcome=order?"Order booked":str(a.outcome,80);
  check(order||["No order","Collection only","Follow-up","Shop closed"].includes(outcome),"Select the visit outcome.");
  Object.assign(v,{end,endAt:now,outcome,notes:str(a.notes,500,false)});break;}
 case "sale":{
  seller();const req=requestId(a.requestId);if(sales.some(o=>o.salesmanId===salesmanId&&o.requestId===req))return result;
  const v=visiting();check(Array.isArray(a.lines)&&a.lines.length>0&&a.lines.length<=100,"Add 1–100 product-colour lines.");
  const keys=new Set<string>();const lines:SaleLine[]=a.lines.map((l:any)=>{
   const p=products.find(p=>p.code===l.code);check(p&&p.colors.includes(l.color),"Select a valid product and colour.");
   const bdl=Number(l.bdl);check(Number.isSafeInteger(bdl)&&bdl>0&&bdl<=100000&&Number(l.pack)===p!.pack,"Invalid BDL quantity or changed packing. Refresh and retry.");
   const ratePaise=paise(l.rate),pcs=bdl*p!.pack,totalPaise=pcs*ratePaise,k=p!.code+"|"+l.color;
   check(!keys.has(k)&&Number.isSafeInteger(totalPaise)&&totalPaise<=100000000000,"Duplicate item-colour or amount too large.");keys.add(k);
   return {code:p!.code,name:p!.name,color:l.color,bdl,pack:p!.pack,pcs,ratePaise,totalPaise};});
  const totalPaise=lines.reduce((n,l)=>n+l.totalPaise,0);check(Number.isSafeInteger(totalPaise)&&totalPaise<=100000000000,"Order amount too large.");
  result.push({...base,kind:"sale",salesmanId,shiftId:v.shiftId,visitId:v.id,retailerId:v.retailerId,date,lines,totalPaise,status:"Booked",note:str(a.note,500,false),requestId:req});break;}
 case "payment":{
  seller();const req=requestId(a.requestId);if(result.some(r=>r.kind==="payment"&&r.salesmanId===salesmanId&&r.requestId===req))return result;
  const v=visiting(),method=str(a.method,30);check(["Cash","UPI","Bank transfer","Cheque"].includes(method),"Select payment method.");
  result.push({...base,kind:"payment",salesmanId,shiftId:v.shiftId,visitId:v.id,retailerId:v.retailerId,date,amountPaise:paise(a.amount),method,reference:str(a.reference,100,false),requestId:req});break;}
 case "saleStatus":{
  check(actor.mode==="manager","Distributor or admin approval required.");
  const o=sales.find(o=>o.id===a.id);check(o&&o.status==="Booked","Only booked orders can be completed or cancelled.");
  check(["Completed","Cancelled"].includes(a.status),"Select a valid status.");
  Object.assign(o!,{status:a.status,...(a.status==="Completed"?{completedAt:now,completedDate:date}:{})});break;}
 default:throw Error("Unknown action.");
 }
 return result;
}
// GPS checkpoints are straight-line estimates, not road mileage. Odometer is self-reported.
export function shiftDistance(shift:Shift,records:SfaRecord[]){
 const points=[{at:shift.at,gps:shift.start},...records.filter((r):r is Visit=>r.kind==="visit"&&r.shiftId===shift.id).flatMap(v=>[{at:v.at,gps:v.start},...(v.end&&v.endAt?[{at:v.endAt,gps:v.end}]:[])]),...(shift.end&&shift.endAt?[{at:shift.endAt,gps:shift.end}]:[])].sort((a,b)=>a.at-b.at);
 let gpsKm=0;for(let i=1;i<points.length;i++)gpsKm+=km(points[i-1].gps,points[i].gps);
 return {gpsKm,odometerKm:shift.endKm===undefined||shift.startKm===undefined?null:shift.endKm-shift.startKm};
}
export function dailyMetrics(records:SfaRecord[],salesmanId:string,date:string){
 const own=records.filter(r=>r.kind!=="retailer"&&r.salesmanId===salesmanId);
 const shifts=own.filter((r):r is Shift=>r.kind==="shift"&&r.date===date),visits=own.filter((r):r is Visit=>r.kind==="visit"&&r.date===date),sales=own.filter((r):r is Sale=>r.kind==="sale");
 const booked=sales.filter(o=>o.date===date&&o.status!=="Cancelled"),completed=sales.filter(o=>o.status==="Completed"&&o.completedDate===date);
 const distance=shifts.map(s=>shiftDistance(s,own));
 const productive=new Set(booked.map(o=>o.retailerId));
 return {attendance:shifts.some(s=>!s.endAt)?"On duty":shifts.length?"Present":"No record",visited:new Set(visits.map(v=>v.retailerId)).size,visits:visits.length,productive:productive.size,bookedPaise:booked.reduce((n,o)=>n+o.totalPaise,0),completedPaise:completed.reduce((n,o)=>n+o.totalPaise,0),paymentsPaise:own.filter((r):r is Payment=>r.kind==="payment"&&r.date===date).reduce((n,p)=>n+p.amountPaise,0),gpsKm:distance.reduce((n,d)=>n+d.gpsKm,0),odometerKm:distance.length&&distance.every(d=>d.odometerKm!==null)?distance.reduce((n,d)=>n+d.odometerKm!,0):null,newRetailers:records.filter(r=>r.kind==="retailer"&&r.createdBy===salesmanId&&indiaDate(r.at)===date).length};
}
export function sellerView(records:SfaRecord[],id:string):SfaRecord[]{return records.filter(r=>r.kind==="retailer"||r.salesmanId===id);}
