import {gps,km,indiaDate,type GPS,type SfaProduct} from "./sfa";
export type Policy={salary:number;perKm:number;localDaily:number;outDaily:number;localFood:number;outFood:number;target:number;incentive:number;maxDiscount:number;basis:"booked"|"completed"};
export type Employee={id:string;username:string;name:string;phone:string;territory:string;status:string;assignments:string[];policy:Policy};
export type CompanyProduct=SfaProduct&{dealerRate?:number};
export type Dist={id:string;firm:string;city:string;status:string;source?:"Bizom";linked?:boolean;linkedAccountId?:string};
type Base={id:string;date:string;at:number;distributorId?:string;salesmanId?:string};
export type Shop=Base&{kind:"retailer";distributorId:string;name:string;phone:string;city:string;address:string;gps?:GPS;photo?:string;legacy?:boolean;source?:"Bizom";sourceOutletId?:string;beat?:string;beatId?:string};
export type Route=Base&{kind:"route";salesmanId:string;distributorId:string;retailerId:string;active:boolean};
export type Duty=Base&{kind:"duty";salesmanId:string;start:GPS;startPhoto:string;startKm:number;travel:"Local"|"Outstation";policy:Policy;end?:GPS;endPhoto?:string;endKm?:number;endAt?:number};
export type Visit=Base&{kind:"visit";salesmanId:string;distributorId:string;retailerId:string;dutyId:string;start:GPS;end?:GPS;endAt?:number;outcome?:string;note?:string};
export type Line={code:string;name:string;color:string;pcs:number;dp:number;discount:number;effectiveDiscount:number;basicPaise:number;gstPaise:number;totalPaise:number;discountPaise:number};
export type Order=Base&{kind:"order";salesmanId:string;distributorId:string;retailerId:string;dutyId:string;visitId:string;lines:Line[];orderDiscount:number;totalPaise:number;basicPaise:number;gstPaise:number;discountPaise:number;status:"Booked"|"Completed"|"Cancelled";note:string;requestId:string;completedAt?:number;fulfilmentManaged?:boolean;offlineCapturedAt?:number};
export type Pay=Base&{kind:"pay";salesmanId:string;dutyId:string;approvedKm:number;salary:number;travel:number;daily:number;food:number;incentive:number;eligibleSales:number;total:number;note:string};
export type Rec=Shop|Route|Duty|Visit|Order|Pay;
export type Actor={mode:"admin"}|{mode:"distributor";distributorId:string;distributorAliases?:string[]}|{mode:"employee";employee:Employee};
export function distributorOwns(actor:Extract<Actor,{mode:"distributor"}>,id:string|undefined){return !!id&&(actor.distributorId===id||!!actor.distributorAliases?.includes(id))}
export const zeroPolicy:Policy={salary:0,perKm:0,localDaily:0,outDaily:0,localFood:0,outFood:0,target:0,incentive:0,maxDiscount:0,basis:"booked"};
export function check(v:unknown,m:string):asserts v{if(!v)throw Error(m)}
export function field(v:unknown,max:number,required=true){const s=typeof v==="string"?v.trim():"";check((!required||s.length>0)&&s.length<=max,"Enter a valid field (max "+max+" characters).");return s}
function number(v:unknown,min:number,max:number,decimals=2){check(v!==null&&v!==undefined&&v!==""&&["number","string"].includes(typeof v),"Enter a number.");const n=Number(v);check(Number.isFinite(n)&&n>=min&&n<=max&&Math.abs(n*10**decimals-Math.round(n*10**decimals))<.00001,"Enter a valid number between "+min+" and "+max+".");return n}
export function parsePolicy(p:any):Policy{check(p&&["booked","completed"].includes(p.basis),"Select sales incentive basis.");return {...Object.fromEntries(["salary","perKm","localDaily","outDaily","localFood","outFood","target","incentive"].map(k=>[k,Math.round(number(p[k],0,k==="target"?100000000:1000000)*100)])),maxDiscount:number(p.maxDiscount,0,100),basis:p.basis} as Policy}
export function priceSecondary(dp:number,pcs:number,discount:number,orderDiscount:number,maxDiscount:number){
 const q=number(pcs,1,100000,0),item=number(discount,0,100),order=number(orderDiscount,0,100),effectiveDiscount=100*(1-(1-item/100)*(1-order/100));
 check(effectiveDiscount<=maxDiscount+1e-8,"Combined item and order discount exceeds the Admin limit.");
 check(Number.isFinite(dp)&&dp>0&&dp<=10000000,"Dealer price unavailable. Update Item Master.");
 const gross=Math.round(dp*100)*q;check(gross<=100000000000,"Line value too large.");
 const raw=gross*(1-item/100)*(1-order/100);
 const totalPaise=Math.round(raw);
 // Calculate on unrounded basic price, then allocate rounded GST as residual.
 const basicPaise=Math.round(raw/1.18);
 return {effectiveDiscount,basicPaise,gstPaise:totalPaise-basicPaise,totalPaise,discountPaise:gross-totalPaise};
}
export function payCalc(d:Duty,records:Rec[],approvedKm:number){
 const sales=records.filter((r):r is Order=>r.kind==="order"&&r.dutyId===d.id&&r.status!=="Cancelled"&&(d.policy.basis==="booked"||r.status==="Completed"));
 const eligibleSales=sales.reduce((n,r)=>n+r.totalPaise,0),p=d.policy,travel=Math.round(approvedKm*p.perKm),daily=d.travel==="Local"?p.localDaily:p.outDaily,food=d.travel==="Local"?p.localFood:p.outFood,incentive=p.target>0&&eligibleSales>=p.target?p.incentive:0;
 return {salary:p.salary,travel,daily,food,incentive,eligibleSales,total:p.salary+travel+daily+food+incentive};
}
export function estimatedKm(d:Duty,records:Rec[]){const points=[{at:d.at,g:d.start},...records.filter((r):r is Visit=>r.kind==="visit"&&r.dutyId===d.id).flatMap(v=>[{at:v.at,g:v.start},...(v.end&&v.endAt?[{at:v.endAt,g:v.end}]:[])]),...(d.end&&d.endAt?[{at:d.endAt,g:d.end}]:[])].sort((a,b)=>a.at-b.at);return points.slice(1).reduce((sum,x,i)=>sum+km(points[i].g,x.g),0)}
export function applyCompany(records:Rec[],legacy:Shop[],actor:Actor,a:any,employees:Employee[],distributors:Dist[],products:CompanyProduct[],photo?:string,now=Date.now()):Rec[]{
 const r=structuredClone(records),date=indiaDate(now),base={id:crypto.randomUUID(),date,at:now},emp=actor.mode==="employee"?actor.employee:undefined,id=emp?.id;
 const duty=r.find((x):x is Duty=>x.kind==="duty"&&x.salesmanId===id&&!x.endAt),visit=r.find((x):x is Visit=>x.kind==="visit"&&x.salesmanId===id&&!x.endAt);
 const employee=()=>{check(emp&&emp.status==="active","Company salesman login required.");return emp};
 const working=()=>{employee();check(duty,"Start duty first.");return duty};
 const distributor=(d:string,e?:Employee)=>{check(distributors.some(x=>x.id===d&&x.status==="active")&&(!e||e.assignments.includes(d)),"Distributor is not active or assigned.");return d};
 const shop=(shopId:string,e?:Employee)=>{const s=[...r.filter((x):x is Shop=>x.kind==="retailer"),...legacy].find(x=>x.id===shopId);check(s,"Retailer not found.");distributor(s.distributorId,e);return s};
 const manager=()=>check(actor.mode==="admin","Admin login required.");
 const route=(s:Shop,e:Employee,active:boolean,day:string)=>{const old=r.find((x):x is Route=>x.kind==="route"&&x.retailerId===s.id&&x.salesmanId===e.id&&x.date===day);if(old)old.active=active;else if(active)r.push({...base,id:crypto.randomUUID(),date:day,kind:"route",salesmanId:e.id,distributorId:s.distributorId,retailerId:s.id,active:true})};
 switch(a.action){
 case "start":{const e=employee();check(!duty&&!r.some(x=>x.kind==="duty"&&x.salesmanId===id&&x.date===date),"Duty already recorded for today or still open.");check(a.consent===true,"Confirm work-only GPS and photo notice.");check(photo,"Take a start selfie.");check(a.travel==="Local"||a.travel==="Outstation","Select duty type.");r.push({...base,kind:"duty",salesmanId:e.id,start:gps(a.gps),startPhoto:photo,startKm:number(a.odometer,0,10000000,1),travel:a.travel,policy:{...e.policy}});break}
 case "end":{const d=working();check(!visit,"Check out of the retailer first.");check(photo,"Take an end selfie.");Object.assign(d,{end:gps(a.gps),endPhoto:photo,endKm:number(a.odometer,d.startKm,10000000,1),endAt:now});break}
 case "retailer":{check(actor.mode==="admin"||emp,"Admin or company salesman required.");if(emp)working();const d=distributor(a.distributorId,emp),name=field(a.name,150),phone=field(a.phone,30),city=field(a.city,100),address=field(a.address,300);check(![...r,...legacy].some(x=>x.kind==="retailer"&&x.distributorId===d&&x.name.toLowerCase()===name.toLowerCase()&&x.phone===phone),"Retailer already exists.");if(emp)check(photo&&a.gps,"Shop photo and location are required.");const s:Shop={...base,kind:"retailer",salesmanId:id,distributorId:d,name,phone,city,address,...(photo?{photo}:{}),...(a.gps?{gps:gps(a.gps)}:{})};r.push(s);if(emp)route(s,emp,true,date);break}
 case "route":{check(actor.mode==="admin"||emp,"Admin or company salesman required.");const e=emp||employees.find(x=>x.id===a.salesmanId);check(e&&e.status==="active","Select an active salesman.");const s=shop(a.retailerId,e);check(typeof a.date==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(a.date)&&a.date>=date,"Select today or a future date.");route(s,e,a.active===true,a.date);break}
 case "checkin":{const d=working();check(!visit,"Check out of the existing visit first.");const s=shop(a.retailerId,emp);r.push({...base,date:d.date,kind:"visit",salesmanId:emp!.id,distributorId:s.distributorId,retailerId:s.id,dutyId:d.id,start:gps(a.gps)});break}
 case "checkout":{working();check(visit,"Check in to a retailer first.");const order=r.some(x=>x.kind==="order"&&x.visitId===visit.id&&x.status!=="Cancelled");const outcome=order?"Order booked":field(a.outcome,80);check(order||["No order","Follow-up","Shop closed"].includes(outcome),"Select visit result.");Object.assign(visit,{end:gps(a.gps),endAt:now,outcome,note:field(a.note,500,false)});break}
 case "order":{const e=employee();check(typeof a.requestId==="string"&&/^[0-9a-f-]{36}$/i.test(a.requestId),"Invalid request ID.");if(r.some(x=>x.kind==="order"&&x.salesmanId===id&&x.requestId===a.requestId))return r;const offline=a.offline;let bookingVisit=visit,bookingDuty=duty;
 if(offline){check(typeof offline==="object"&&Number.isSafeInteger(offline.capturedAt)&&offline.capturedAt<=now+300000&&offline.capturedAt>=now-30*86400000,"Offline booking date invalid or older than 30 days.");
 bookingVisit=r.find((x):x is Visit=>x.kind==="visit"&&x.id===offline.visitId&&x.salesmanId===e.id);
 check(bookingVisit&&bookingVisit.at<=offline.capturedAt&&(!bookingVisit.endAt||offline.capturedAt<=bookingVisit.endAt),"Saved order does not match the original visit.");
 bookingDuty=r.find((x):x is Duty=>x.kind==="duty"&&x.id===bookingVisit!.dutyId&&x.salesmanId===e.id);
 check(bookingDuty&&bookingDuty.at<=offline.capturedAt&&(!bookingDuty.endAt||offline.capturedAt<=bookingDuty.endAt),"Saved order does not match duty.");
 check(Number.isSafeInteger(offline.expectedTotal),"Offline price snapshot missing.");
 }else{bookingDuty=working();check(bookingVisit,"Check in to a retailer first.");}
 check(bookingDuty&&bookingVisit,"Original duty/visit unavailable.");const d=bookingDuty,v=bookingVisit;distributor(v.distributorId,e);check(Array.isArray(a.lines)&&a.lines.length>0&&a.lines.length<=100,"Add 1–100 product-colour lines.");const keys=new Set<string>(),orderDiscount=number(a.orderDiscount,0,100),lines:Line[]=a.lines.map((l:any)=>{const p=products.find(x=>x.code===l.code);check(p&&p.colors.includes(l.color)&&p.dealerRate,"Product, colour or dealer price unavailable.");const key=p.code+"|"+l.color;check(!keys.has(key),"Duplicate product-colour line.");keys.add(key);const pcs=number(l.pcs,1,100000,0),discount=number(l.discount,0,100);return {code:p.code,name:p.name,color:l.color,pcs,dp:p.dealerRate,discount,...priceSecondary(p.dealerRate,pcs,discount,orderDiscount,e.policy.maxDiscount)}});const total=(k:"totalPaise"|"basicPaise"|"gstPaise"|"discountPaise")=>lines.reduce((n,x)=>n+x[k],0);check(total("totalPaise")<=100000000000,"Order amount too large.");if(offline)check(total("totalPaise")===offline.expectedTotal&&a.lines.every((l:any,i:number)=>l.expectedDP===lines[i].dp),"Dealer price changed. Review and rebook at current prices.");r.push({...base,date:d.date,kind:"order",salesmanId:e.id,distributorId:v.distributorId,retailerId:v.retailerId,visitId:v.id,...(offline?{offlineCapturedAt:offline.capturedAt}:{}),dutyId:d.id,lines,orderDiscount,totalPaise:total("totalPaise"),basicPaise:total("basicPaise"),gstPaise:total("gstPaise"),discountPaise:total("discountPaise"),status:"Booked",note:field(a.note,500,false),requestId:a.requestId});break}
 case "status":{check(actor.mode!=="employee","Distributor or Admin approval required.");const o=r.find((x):x is Order=>x.kind==="order"&&x.id===a.id);check(o&&o.status==="Booked"&&(actor.mode==="admin"||distributorOwns(actor,o.distributorId)),"Order not accessible or already finalized.");check(!o.fulfilmentManaged,"Use Phase 2 fulfilment to update this order.");check(a.status==="Completed"||a.status==="Cancelled","Invalid order status.");Object.assign(o,{status:a.status,...(a.status==="Completed"?{completedAt:now}:{})});break}
 case "approvePay":{manager();const d=r.find((x):x is Duty=>x.kind==="duty"&&x.id===a.dutyId);check(d?.endAt&&d.endKm!==undefined,"Duty must be closed first.");check(!r.some(x=>x.kind==="pay"&&x.dutyId===d.id),"Payroll for this duty already approved.");const approvedKm=number(a.approvedKm,0,100000,1),note=field(a.note,500,Math.abs(approvedKm-(d.endKm-d.startKm))>.05);r.push({...base,date:d.date,kind:"pay",salesmanId:d.salesmanId,dutyId:d.id,approvedKm,note,...payCalc(d,r,approvedKm)});break}
 default:throw Error("Invalid action.");
 }
 return r;
}
export function companyView(records:Rec[],legacy:Shop[],actor:Actor):Rec[]{
 const all=[...records,...legacy];if(actor.mode==="admin")return all;
 if(actor.mode==="distributor")return all.filter(x=>distributorOwns(actor,x.distributorId)&&(x.kind==="retailer"||x.kind==="order"));
 const e=actor.employee;return all.filter(x=>x.kind==="retailer"?e.assignments.includes(x.distributorId):x.salesmanId===e.id);
}
