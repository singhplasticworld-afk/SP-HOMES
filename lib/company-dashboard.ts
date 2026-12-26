import {type Employee,type Dist,type Rec,type Duty,type Pay,type Visit,type Order,type Shop,payCalc} from "./company-sales";
import {type Phase1Data,plannedVisits,plannedStatuses} from "./company-phase1";
import {type Phase2Data,fulfilment} from "./company-phase2";
import {type Task} from "./company-tasks";
import {indiaDate} from "./sfa";
export function companyDashboard(employees:Employee[],distributors:Dist[],records:Rec[],phase:Phase1Data|null,phase2:Phase2Data|null,tasks:Task[]|null,day:string,today:string){
 const duties=records.filter((r):r is Duty=>r.kind==="duty"&&r.date===day);
 const visits=records.filter((r):r is Visit=>r.kind==="visit"&&r.date===day);
 const orders=records.filter((r):r is Order=>r.kind==="order"&&r.date===day&&r.status!=="Cancelled");
 const pay=records.filter((r):r is Pay=>r.kind==="pay"&&r.date===day);
 const plans=phase?plannedStatuses(plannedVisits(phase.plans,records,day,day),records,today):null;
 const open=(t:Task)=>t.status==="Pending"||t.status==="In progress";
 const orderRows=orders.map(o=>({o,f:phase2?fulfilment(o,phase2.moves):null}));
 const sum=(os:typeof orderRows)=>({count:os.length,booked:os.reduce((n,r)=>n+r.o.totalPaise,0),delivered:phase2?os.reduce((n,r)=>n+(r.f?.netValue||0),0):null,pending:phase2?os.reduce((n,r)=>n+(r.f?.pendingValue||0),0):null});
 const sellers=employees.filter(e=>e.status==="active"||duties.some(d=>d.salesmanId===e.id)||visits.some(v=>v.salesmanId===e.id)||orders.some(o=>o.salesmanId===e.id)).map(e=>{
  const ds=duties.filter(d=>d.salesmanId===e.id),v=visits.filter(v=>v.salesmanId===e.id),os=orderRows.filter(o=>o.o.salesmanId===e.id),p=pay.filter(p=>p.salesmanId===e.id),plan=plans?.filter(p=>p.salesmanId===e.id),leave=phase2?.leaves.some(l=>l.salesmanId===e.id&&l.status==="Approved"&&l.from<=day&&l.to>=day),d=ds[0],policy=d?.policy||e.policy,eligible=os.filter(r=>policy.basis==="booked"||r.o.status==="Completed").reduce((n,r)=>n+r.o.totalPaise,0),task=tasks?.filter(t=>t.salesmanId===e.id&&open(t)&&t.due<=day);
  return {employee:e,attendance:ds.some(d=>!d.endAt)?day===today?"On duty":"Duty not closed":ds.length?"Present":leave?"Approved leave":day>today?"Upcoming":"No record",duty:d,visited:new Set(v.map(v=>v.retailerId)).size,productive:new Set(os.map(r=>r.o.retailerId)).size,planned:plan?.length??null,covered:plan?.filter(p=>p.status==="Visited").length??null,missed:plan?.filter(p=>p.status==="Missed").length??null,...sum(os),target:policy.target,achievement:policy.target>0?eligible/policy.target*100:null,km:ds.some(d=>d.endKm!==undefined)?ds.reduce((n,d)=>n+(d.endKm===undefined?0:d.endKm-d.startKm),0):null,openTasks:task?.length??null,pendingPay:ds.filter(d=>d.endAt&&!p.some(x=>x.dutyId===d.id)).length,approvedIncentive:p.length?p.reduce((n,x)=>n+x.incentive,0):null,estimatedIncentive:ds.filter(d=>d.endAt&&!p.some(x=>x.dutyId===d.id)).reduce((n,d)=>n+payCalc(d,records,(d.endKm??d.startKm)-d.startKm).incentive,0)};
 });
 const canonical=new Map(distributors.map(d=>[d.id,d.linkedAccountId||d.id])),group=(id:string)=>canonical.get(id)||id,base=distributors.filter(d=>!d.linkedAccountId);
 const distro=base.map(d=>{
  const ids=distributors.filter(x=>group(x.id)===d.id).map(x=>x.id),belongs=(id:string)=>ids.includes(id),v=visits.filter(x=>belongs(x.distributorId)),os=orderRows.filter(x=>belongs(x.o.distributorId)),shops=records.filter((r):r is Shop=>r.kind==="retailer"&&belongs(r.distributorId)),moves=phase2?.moves.filter(m=>belongs(m.distributorId)&&indiaDate(m.at)===day);
  return {dist:d,aliases:distributors.filter(x=>x.linkedAccountId===d.id).map(x=>x.firm),mapped:employees.filter(e=>e.status==="active"&&e.assignments.some(belongs)).length,outlets:shops.length,visited:new Set(v.map(x=>x.retailerId)).size,productive:new Set(os.map(x=>x.o.retailerId)).size,...sum(os),acceptedToday:moves?.filter(x=>x.action==="accept").length??null,deliveriesToday:moves?.filter(x=>x.action==="deliver").length??null,returnsToday:moves?.filter(x=>x.action==="return").length??null};
 }).filter(r=>r.dist.status==="active"||r.outlets||r.visited||r.count||r.mapped);
 return {sellers,distro,plans,orders:sum(orderRows),visits:new Set(visits.map(v=>v.salesmanId+"|"+v.retailerId)).size,active:employees.filter(e=>e.status==="active").length,attended:new Set(duties.map(d=>d.salesmanId)).size,openTasks:tasks?.filter(t=>open(t)&&t.due<=day).length??null,overdueTasks:tasks?.filter(t=>open(t)&&t.due<today).length??null,pendingLeave:phase2?.leaves.filter(l=>l.status==="Pending").length??null,pendingExpense:phase2?.expenses.filter(l=>l.status==="Pending").length??null,pendingPay:sellers.reduce((n,r)=>n+r.pendingPay,0)};
}
