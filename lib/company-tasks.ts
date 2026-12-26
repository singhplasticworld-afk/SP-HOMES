import {type Actor,type Employee,type Dist,type Shop,check,field} from "./company-sales";
import {validDate} from "./company-phase1";
export type TaskStatus="Pending"|"In progress"|"Completed"|"Cancelled";
export type Task={kind:"task";id:string;salesmanId:string;distributorId?:string;retailerId?:string;title:string;description:string;due:string;priority:"Normal"|"High";status:TaskStatus;createdAt:number;updatedAt:number;completionNote?:string;completedAt?:number;cancelNote?:string};
export function visibleTasks(rows:Task[],actor:Actor){return actor.mode==="admin"?rows:actor.mode==="employee"?rows.filter(r=>r.salesmanId===actor.employee.id):[]}
export function createTask(actor:Actor,a:any,employees:Employee[],distributors:Dist[],shops:Shop[],today:string,now=Date.now()):Task{
 check(actor.mode==="admin","Admin login required.");
 check(typeof a.requestId==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(a.requestId),"Invalid task request.");
 const emp=employees.find(e=>e.id===a.salesmanId&&e.status==="active");check(emp,"Select an active salesman.");
 const distributorId=typeof a.distributorId==="string"?a.distributorId:"",retailerId=typeof a.retailerId==="string"?a.retailerId:"";
 check(!distributorId||emp.assignments.includes(distributorId)&&distributors.some(d=>d.id===distributorId&&d.status==="active"),"Select an active distributor assigned to this salesman.");
 check(!retailerId||!!distributorId&&shops.some(s=>s.id===retailerId&&s.distributorId===distributorId),"Select an outlet under the assigned distributor.");
 check(validDate(a.due)&&a.due>=today,"Choose today or a future due date.");
 check(a.priority==="Normal"||a.priority==="High","Select priority.");
 return {kind:"task",id:"task:"+a.requestId,salesmanId:emp.id,...(distributorId?{distributorId}:{}),...(retailerId?{retailerId}:{}),title:field(a.title,120),description:field(a.description,1000,false),due:a.due,priority:a.priority,status:"Pending",createdAt:now,updatedAt:now};
}
export function changeTask(task:Task,actor:Actor,a:any,now=Date.now()):Task{
 check(task.status==="Pending"||task.status==="In progress","This task is already closed.");
 if(actor.mode==="admin"){
  check(a.action==="cancelTask","Admin can cancel an open task.");
  return {...task,status:"Cancelled",cancelNote:field(a.note,500),updatedAt:now};
 }
 check(actor.mode==="employee"&&actor.employee.status==="active"&&task.salesmanId===actor.employee.id,"Task not available.");
 if(a.action==="startTask"){check(task.status==="Pending","Task is already in progress.");return {...task,status:"In progress",updatedAt:now}}
 check(a.action==="completeTask","Invalid task action.");
 return {...task,status:"Completed",completionNote:field(a.note,500),completedAt:now,updatedAt:now};
}
