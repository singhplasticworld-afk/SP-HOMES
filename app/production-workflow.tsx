"use client";
import {ClipboardList,Factory,SlidersHorizontal,Package,Users,ArrowDown,ChevronRight,Boxes,Wrench} from "lucide-react";
import type {State} from "../lib/operations";

const stages=[
 {page:"production-plan",title:"Production Planning",sub:"Plan what to make next",detail:"Plan item, colour and quantity against demand and available stock.",Icon:ClipboardList},
 {page:"production",title:"Production",sub:"Record daily production",detail:"Enter actual machine, mould, operator and production quantities.",Icon:Factory},
 {page:"process-records",title:"Process Records",sub:"Machine setting records",detail:"Review production parameters and deviations from the process standard.",Icon:SlidersHorizontal},
 {page:"packing-plan",title:"Packing Planner",sub:"Mixed and single BDL plan",detail:"Prepare single and mixed BDL quantities using actual available PCS.",Icon:Package}
] as const;
const number=(n:number)=>n.toLocaleString("en-IN");
export function ProductionWorkflowNav({page,go}:{page:string,go:(page:string)=>void}){
 return <nav className="production-stage-nav" aria-label="Production workflow">
  <button type="button" onClick={()=>go("production-workflow")} className="workflow-back"><Factory size={17}/> Workflow</button>
  {stages.map((s,i)=><button key={s.page} type="button" aria-current={page===s.page?"step":undefined} className={page===s.page?"current":""} onClick={()=>go(s.page)}><span>{i+1}</span>{s.title}</button>)}
  <button type="button" className={page==="attendance"?"current":""} aria-current={page==="attendance"?"page":undefined} onClick={()=>go("attendance")}><Users size={15}/> Attendance</button>
  <button type="button" data-testid="workflow-mould-repairs" className={page==="mould-repairs"?"current":""} aria-current={page==="mould-repairs"?"page":undefined} onClick={()=>go("mould-repairs")}><Wrench size={15}/> Mould Repairs</button>
 </nav>;
}
export default function ProductionWorkflow({state,go,canPack,date}:{state:State,go:(page:string)=>void,canPack:boolean,date:string}){
 const production=state.logs.filter(l=>l.type==="Production"&&l.date===date);
 const metrics=[
  [number((state.productionPlans||[]).filter(p=>p.status==="Draft"||p.status==="Released").length),"Active plans"],
  [number(production.reduce((n,l)=>n+Number(l.pcs||0),0))+" PCS","Produced today"],
  [number(production.filter(l=>l.processActual&&Object.keys(l.processActual).length>0).length),"Captured settings today"],
  [number(state.loose.reduce((n,l)=>n+Number(l.pcs||0),0))+" PCS","Loose production stock"]
 ];
 const attendance=(state.attendanceRecords||[]).filter(r=>r.date===date);
 return <section className="production-workflow">
  <div className="production-flow-grid">
   <div className="production-flow-main">
    {stages.map(({page,title,sub,detail,Icon},i)=><div key={page}>
     {i>0&&<div className="production-flow-arrow" aria-hidden="true"><ArrowDown size={20}/></div>}
     <button type="button" className="production-flow-card" onClick={()=>go(page)}>
      <div className="production-flow-icon"><Icon size={25}/></div>
      <div className="production-flow-text"><div className="production-flow-step">STEP {i+1}</div><h2>{title}</h2><p className="production-flow-hindi">{sub}</p><p>{detail}</p></div>
      <div className="production-flow-stat"><strong>{metrics[i][0]}</strong><small>{metrics[i][1]}</small></div><ChevronRight className="production-flow-chevron" size={22}/>
     </button>
    </div>)}
   </div>
   <aside className="production-flow-attendance">
    <div className="production-flow-side-title"><Users size={23}/><h2>Production Attendance</h2></div>
        <p>Daily employee attendance and shift records, alongside the production workflow.</p>
    <div className="production-attendance-metric"><strong>{number(attendance.length)}</strong><small>Attendance records today</small></div>
    <button type="button" className="secondary" onClick={()=>go("attendance")}>Open Attendance <ChevronRight size={17}/></button>
    <button type="button" className="secondary" data-testid="workflow-open-mould-repairs" onClick={()=>go("mould-repairs")}>Open Mould Repairs <Wrench size={17}/></button>
   </aside>
  </div>
  <div className="production-flow-handoff">
   <Boxes size={25}/><div><h2>Handover to Packing Department</h2><p>Linked extra production increases a feasible packing revision. Output entered without a plan is available in Stock-based Packing. Packing records actual bundles and prepares the final report.</p></div>
   {canPack&&<button type="button" className="secondary" onClick={()=>go("packing")}>Open Packing <ChevronRight size={17}/></button>}
  </div>
 </section>;
}
