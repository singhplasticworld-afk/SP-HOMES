import {distributorOwns,type Employee,type Shop,type Rec,type Route,type Visit,type Order,type Duty,type Pay,type Dist,type Actor,check,field} from "./company-sales";
export type Frequency="once"|"weekly"|"fortnightly"|"monthly";
export type JourneyPlan={kind:"plan";id:string;name:string;salesmanId:string;distributorId:string;retailerIds:string[];frequency:Frequency;startDate:string;endDate?:string;createdAt:number};
export type MonthlyTarget={kind:"target";id:string;salesmanId:string;month:string;salesPaise:number;basis:"booked"|"completed";visits:number;productive:number;newRetailers:number;updatedAt:number};
export type OutletProfile={kind:"profile";id:string;retailerId:string;distributorId:string;category:"Unclassified"|"A"|"B"|"C";outletType:"Unspecified"|"Retail"|"Wholesale"|"Mixed";updatedAt:number};
export type OutletSettings={kind:"settings";id:"outlet-settings";activeDays:number;inactiveDays:number;newDays:number;updatedAt:number};
export type Phase1Record=JourneyPlan|MonthlyTarget|OutletProfile|OutletSettings;
export type Phase1Data={plans:JourneyPlan[];targets:MonthlyTarget[];profiles:OutletProfile[];settings:OutletSettings};
export const defaultSettings:OutletSettings={kind:"settings",id:"outlet-settings",activeDays:30,inactiveDays:60,newDays:30,updatedAt:0};
export const emptyPhase1:Phase1Data={plans:[],targets:[],profiles:[],settings:defaultSettings};
export const DAY=86400000;
export function validDate(s:unknown):s is string{if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const n=Date.parse(s);return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===s}
export function validMonth(s:unknown):s is string{return typeof s==="string"&&/^\d{4}-\d{2}$/.test(s)&&validDate(s+"-01")}
export const addDays=(d:string,n:number)=>new Date(Date.parse(d)+n*DAY).toISOString().slice(0,10);
export const daysBetween=(a:string,b:string)=>Math.round((Date.parse(b)-Date.parse(a))/DAY);
export const dayRange=(from:string,to:string)=>{check(validDate(from)&&validDate(to)&&daysBetween(from,to)>=0&&daysBetween(from,to)<=366,"Choose a valid date range of up to 367 days.");return Array.from({length:daysBetween(from,to)+1},(_,i)=>addDays(from,i))};
export function monthRange(month:string){check(validMonth(month),"Select a valid month.");const d=new Date(month+"-01T00:00:00Z");d.setUTCMonth(d.getUTCMonth()+1);return {from:month+"-01",to:addDays(d.toISOString().slice(0,10),-1)}}
function whole(v:unknown,min:number,max:number){check(v!==""&&v!==null&&v!==undefined&&["number","string"].includes(typeof v),"Enter a number.");const n=Number(v);check(Number.isSafeInteger(n)&&n>=min&&n<=max,"Enter a whole number between "+min+" and "+max+".");return n}
function rupees(v:unknown){check(v!==""&&v!==null&&v!==undefined&&["number","string"].includes(typeof v),"Enter the target amount.");const n=Number(v);check(Number.isFinite(n)&&n>=0&&n<=100000000&&Math.abs(n*100-Math.round(n*100))<.000001,"Enter a valid sales target in rupees.");return Math.round(n*100)}
export function planOccurs(p:JourneyPlan,d:string){if(d<p.startDate||p.endDate&&d>p.endDate)return false;const diff=daysBetween(p.startDate,d);if(p.frequency==="once")return diff===0;if(p.frequency==="weekly")return diff%7===0;if(p.frequency==="fortnightly")return diff%14===0;const monthEnd=monthRange(d.slice(0,7)).to;return Number(d.slice(-2))===Math.min(Number(p.startDate.slice(-2)),Number(monthEnd.slice(-2)))}
export const keyFor=(date:string,salesmanId:string,retailerId:string)=>[date,salesmanId,retailerId].join("|");
export type PlannedVisit={key:string;date:string;salesmanId:string;distributorId:string;retailerId:string;source:string;planId?:string};
export function plannedVisits(plans:JourneyPlan[],records:Rec[],from:string,to:string):PlannedVisit[]{
 const dates=dayRange(from,to),byKey=new Map<string,PlannedVisit>();
 for(const d of dates)for(const p of plans)if(planOccurs(p,d))for(const retailerId of p.retailerIds){const key=keyFor(d,p.salesmanId,retailerId);if(!byKey.has(key))byKey.set(key,{key,date:d,salesmanId:p.salesmanId,distributorId:p.distributorId,retailerId,source:p.name,planId:p.id})}
 for(const r of records)if(r.kind==="route"&&r.active&&r.date>=from&&r.date<=to){const key=keyFor(r.date,r.salesmanId,r.retailerId);if(!byKey.has(key))byKey.set(key,{key,date:r.date,salesmanId:r.salesmanId,distributorId:r.distributorId,retailerId:r.retailerId,source:"Manual route"})}
 return [...byKey.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
export type PlannedStatus=PlannedVisit&{status:"Visited"|"Missed"|"Pending"|"Upcoming"};
export function plannedStatuses(plans:PlannedVisit[],records:Rec[],today:string):PlannedStatus[]{
 const visited=new Set(records.filter((r):r is Visit=>r.kind==="visit").map(v=>keyFor(v.date,v.salesmanId,v.retailerId))),closed=new Set(records.filter((r):r is Duty=>r.kind==="duty"&&!!r.endAt).map(d=>d.date+"|"+d.salesmanId));
 return plans.map(p=>({...p,status:visited.has(p.key)?"Visited":p.date>today?"Upcoming":p.date<today||closed.has(p.date+"|"+p.salesmanId)?"Missed":"Pending"}))
}
export function phaseView(rows:Phase1Record[],actor:Actor):Phase1Data{
 const plans=rows.filter((r):r is JourneyPlan=>r.kind==="plan"),targets=rows.filter((r):r is MonthlyTarget=>r.kind==="target"),profiles=rows.filter((r):r is OutletProfile=>r.kind==="profile"),settings=rows.find((r):r is OutletSettings=>r.kind==="settings")||defaultSettings;
 return actor.mode==="admin"?{plans,targets,profiles,settings}:actor.mode==="employee"?{plans:plans.filter(p=>p.salesmanId===actor.employee.id&&actor.employee.assignments.includes(p.distributorId)),targets:targets.filter(t=>t.salesmanId===actor.employee.id),profiles:profiles.filter(p=>actor.employee.assignments.includes(p.distributorId)),settings}:{plans:[],targets:[],profiles:profiles.filter(p=>distributorOwns(actor,p.distributorId)),settings}
}
export function applyPhase1(rows:Phase1Record[],actor:Actor,a:any,employees:Employee[],distributors:Dist[],shops:Shop[],today:string,now=Date.now()):Phase1Record{
 check(actor.mode==="admin","Admin login required.");
 if(a.action==="createPlan"){
  const employee=employees.find(e=>e.id===a.salesmanId&&e.status==="active");check(employee,"Select an active salesman.");check(typeof a.distributorId==="string"&&employee.assignments.includes(a.distributorId)&&distributors.some(d=>d.id===a.distributorId&&d.status==="active"),"Select an assigned active distributor.");
  check(Array.isArray(a.retailerIds)&&a.retailerIds.length>0&&a.retailerIds.length<=200&&a.retailerIds.every((id:unknown)=>typeof id==="string"&&shops.some(s=>s.id===id&&s.distributorId===a.distributorId)),"Select 1–200 retailers for the assigned distributor.");
  check(validDate(a.startDate)&&a.startDate>=today,"Choose today or a future first visit date.");check(!a.endDate||validDate(a.endDate)&&a.endDate>=a.startDate,"End date must be on or after the start date.");check(["once","weekly","fortnightly","monthly"].includes(a.frequency),"Select a valid frequency.");
  const name=field(a.name,100),retailerIds=[...new Set<string>(a.retailerIds)];return {kind:"plan",id:"plan:"+crypto.randomUUID(),name,salesmanId:employee.id,distributorId:a.distributorId,retailerIds,startDate:a.startDate,...(a.frequency==="once"?{endDate:a.startDate}:a.endDate?{endDate:a.endDate}:{}),frequency:a.frequency,createdAt:now};
 }
 if(a.action==="stopPlan"){const p=rows.find((x):x is JourneyPlan=>x.kind==="plan"&&x.id===a.id);check(p,"Journey plan not found.");return {...p,endDate:p.endDate&&p.endDate<today?p.endDate:today}}
 if(a.action==="saveTarget"){
  const e=employees.find(e=>e.id===a.salesmanId&&e.status==="active");check(e,"Select an active salesman.");check(validMonth(a.month)&&a.month>=today.slice(0,7),"Set targets for the current or a future month.");check(a.basis==="booked"||a.basis==="completed","Choose booked or fulfilled sales.");
  return {kind:"target",id:"target:"+e.id+":"+a.month,salesmanId:e.id,month:a.month,basis:a.basis,salesPaise:rupees(a.sales),visits:whole(a.visits,0,100000),productive:whole(a.productive,0,100000),newRetailers:whole(a.newRetailers,0,100000),updatedAt:now}
 }
 if(a.action==="saveProfile"){
  const shop=shops.find(s=>s.id===a.retailerId);check(shop,"Retailer not found.");check(["Unclassified","A","B","C"].includes(a.category)&&["Unspecified","Retail","Wholesale","Mixed"].includes(a.outletType),"Select a valid retailer classification.");
  return {kind:"profile",id:"profile:"+shop.id,retailerId:shop.id,distributorId:shop.distributorId,category:a.category,outletType:a.outletType,updatedAt:now}
 }
 if(a.action==="saveSettings"){const activeDays=whole(a.activeDays,1,365),inactiveDays=whole(a.inactiveDays,activeDays+1,730),newDays=whole(a.newDays,1,365);return {kind:"settings",id:"outlet-settings",activeDays,inactiveDays,newDays,updatedAt:now}}
 throw Error("Invalid Phase 1 action.");
}
export type ReportScope={from:string;to:string;salesmanId?:string;distributorId?:string;city?:string;retailerId?:string};
export function scopeData(records:Rec[],planned:PlannedStatus[],scope:ReportScope){
 const shops=new Map(records.filter((r):r is Shop=>r.kind==="retailer").map(s=>[s.id,s]));
 const outlet=(r:{retailerId?:string;distributorId?:string})=>(!scope.distributorId||scope.distributorId===r.distributorId)&&(!scope.city||shops.get(r.retailerId||"")?.city===scope.city)&&(!scope.retailerId||scope.retailerId===r.retailerId);
 const dated=(r:{date:string;salesmanId?:string})=>r.date>=scope.from&&r.date<=scope.to&&(!scope.salesmanId||r.salesmanId===scope.salesmanId);
 const orders=records.filter((r):r is Order=>r.kind==="order"&&r.status!=="Cancelled"&&dated(r)&&outlet(r)),visits=records.filter((r):r is Visit=>r.kind==="visit"&&dated(r)&&outlet(r)),journeys=planned.filter(r=>dated(r)&&outlet(r));
 // Attendance and mileage cannot be allocated to a particular distributor/retailer.
 const companyWide=!scope.distributorId&&!scope.city&&!scope.retailerId;
 const duties=companyWide?records.filter((r):r is Duty=>r.kind==="duty"&&dated(r)):[],pay=companyWide?records.filter((r):r is Pay=>r.kind==="pay"&&dated(r)):[];
 const newShops=records.filter((r):r is Shop=>r.kind==="retailer"&&!r.legacy&&dated(r)&&outlet({...r,retailerId:r.id}));
 return {orders,visits,journeys,duties,pay,newShops,companyWide}
}
export const percent=(num:number,den:number)=>den>0?num/den*100:null;
export function metrics(x:ReturnType<typeof scopeData>){
 const pc=new Set(x.orders.map(o=>o.visitId)),plannedKeys=new Set(x.journeys.map(p=>p.key)),calls=x.visits.length,productive=x.visits.filter(v=>pc.has(v.id)).length,plannedCalls=x.visits.filter(v=>plannedKeys.has(keyFor(v.date,v.salesmanId,v.retailerId))),plannedPC=plannedCalls.filter(v=>pc.has(v.id)).length,booked=x.orders.reduce((n,o)=>n+o.totalPaise,0),fulfilled=x.orders.filter(o=>o.status==="Completed").reduce((n,o)=>n+o.totalPaise,0),qty=x.orders.reduce((n,o)=>n+o.lines.reduce((m,l)=>m+l.pcs,0),0),fulfilledQty=x.orders.filter(o=>o.status==="Completed").reduce((n,o)=>n+o.lines.reduce((m,l)=>m+l.pcs,0),0),planned=x.journeys.filter(p=>p.status!=="Upcoming").length,covered=x.journeys.filter(p=>p.status==="Visited").length,missed=x.journeys.filter(p=>p.status==="Missed").length,pending=x.journeys.filter(p=>p.status==="Pending").length;
 const approvedKm=x.pay.reduce((n,p)=>n+p.approvedKm,0),approvedSales=x.orders.filter(o=>x.pay.some(p=>p.dutyId===o.dutyId)).reduce((n,o)=>n+o.totalPaise,0);
 return {calls,productive,nonProductive:x.visits.filter(v=>!!v.endAt&&!pc.has(v.id)).length,strike:percent(productive,calls),uniqueOutlets:new Set(x.visits.map(v=>v.retailerId)).size,plannedCalls:plannedCalls.length,plannedPC,plannedStrike:percent(plannedPC,plannedCalls.length),unplannedCalls:calls-plannedCalls.length,planned,covered,missed,pending,adherence:percent(covered,planned),booked,fulfilled,qty,fulfilledQty,fulfilment:percent(fulfilledQty,qty),orders:x.orders.length,avgOrder:x.orders.length?booked/x.orders.length:null,linesPerOrder:x.orders.length?x.orders.reduce((n,o)=>n+new Set(o.lines.map(l=>l.code)).size,0)/x.orders.length:null,visitMinutes:x.visits.filter(v=>v.endAt).reduce((n,v)=>n+Math.max(0,(v.endAt!-v.at)/60000),0),approvedKm:x.companyWide&&x.pay.length?approvedKm:null,salesPerKm:x.companyWide&&approvedKm>0?approvedSales/approvedKm:null,reportedKm:x.companyWide&&x.duties.some(d=>d.endKm!==undefined)?x.duties.reduce((n,d)=>n+(d.endKm===undefined?0:d.endKm-d.startKm),0):null,dutyDays:x.companyWide?x.duties.length:null,newRetailers:x.newShops.length};
}
export type Activity="New"|"Potential"|"Active"|"At risk"|"Inactive";
export function outletActivity(shop:Shop,records:Rec[],settings:OutletSettings,asOf:string){
 const orders=records.filter((r):r is Order=>r.kind==="order"&&r.retailerId===shop.id&&r.status!=="Cancelled"&&r.date<=asOf).sort((a,b)=>b.date.localeCompare(a.date)||b.at-a.at),visits=records.filter((r):r is Visit=>r.kind==="visit"&&r.retailerId===shop.id&&r.date<=asOf).sort((a,b)=>b.date.localeCompare(a.date)||b.at-a.at),lastOrder=orders[0]?.date,lastVisit=visits[0]?.date,age=lastOrder?daysBetween(lastOrder,asOf):null;
 const status:Activity=!shop.legacy&&shop.date<=asOf&&daysBetween(shop.date,asOf)<settings.newDays?"New":age===null?"Potential":age<=settings.activeDays?"Active":age<=settings.inactiveDays?"At risk":"Inactive";
 const recent=orders.filter(o=>daysBetween(o.date,asOf)<30),repeat=orders.length>1;return {status,lastOrder,lastVisit,daysSinceOrder:age,orders:orders.length,orders30:recent.length,value30:recent.reduce((n,o)=>n+o.totalPaise,0),repeat}
}
export function monthPerformance(employees:Employee[],records:Rec[],phase:Phase1Data,month:string,today:string){
 const range=monthRange(month),plans=plannedStatuses(plannedVisits(phase.plans,records,range.from,range.to),records,today);
 return employees.map(e=>{const target=phase.targets.find(t=>t.salesmanId===e.id&&t.month===month),m=metrics(scopeData(records,plans,{...range,salesmanId:e.id})),value=target?.basis==="completed"?m.fulfilled:m.booked;return {employee:e,target,metrics:m,value,achievement:target&&target.salesPaise>0?percent(value,target.salesPaise):null}}).sort((a,b)=>(b.achievement??-1)-(a.achievement??-1)||b.value-a.value||a.employee.name.localeCompare(b.employee.name));
}
export function groupLines(orders:Order[]){const groups=new Map<string,{code:string;name:string;color:string;qty:number;fulfilledQty:number;value:number;fulfilled:number;outlets:Set<string>;orders:Set<string>}>();for(const o of orders)for(const l of o.lines){const k=l.code+"|"+l.color,g=groups.get(k)||{code:l.code,name:l.name,color:l.color,qty:0,fulfilledQty:0,value:0,fulfilled:0,outlets:new Set<string>(),orders:new Set<string>()};g.qty+=l.pcs;g.value+=l.totalPaise;if(o.status==="Completed"){g.fulfilledQty+=l.pcs;g.fulfilled+=l.totalPaise}g.outlets.add(o.retailerId);g.orders.add(o.id);groups.set(k,g)}return [...groups.values()].sort((a,b)=>b.value-a.value)}
