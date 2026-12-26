import type {Entry,State} from "./operations";
export type Employee={id:string;name:string;team:string;active:boolean};
export const statuses=["Present","Absent","Half Day","Leave","Weekly Off"] as const;
type Status=typeof statuses[number];
export type Attendance={id:string;employeeId:string;name:string;team:string;date:string;shift:"Day"|"Night"|"Other";status:Status;inTime:string;outTime:string;workedMinutes?:number;remarks:string;enteredBy:string;updatedAt:string};
const txt=(v:unknown,max:number)=>String(v??"").trim().slice(0,max);
function validDate(v:unknown){const d=txt(v,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d))||new Date(d+"T00:00:00Z").toISOString().slice(0,10)!==d)throw Error("Enter valid attendance date.");return d}
function minutes(v:string){if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(v))throw Error("Use valid HH:MM time.");return Number(v.slice(0,2))*60+Number(v.slice(3))}
export function attendanceActions(s:State,a:Entry){
 const employees=s.attendanceEmployees??=[],records=s.attendanceRecords??=[];
 if(a.type==="attendanceEmployee"){
  const id=txt(a.id,50).toUpperCase(),name=txt(a.name,100),team=txt(a.team,80);
  if(!/^[A-Z0-9][A-Z0-9._-]{0,49}$/.test(id)||!name)throw Error("Enter a valid employee ID and name.");
  const old=employees.find(x=>x.id===id);
  const emp={id,name,team,active:a.active!==false};if(old)Object.assign(old,emp);else employees.push(emp);return;
 }
 if(a.type==="attendanceSave"){
  const date=validDate(a.date),enteredBy=txt(a.enteredBy||a.recorder,100);if(!enteredBy)throw Error("Enter attendance recorder.");
  if(!Array.isArray(a.lines)||!a.lines.length||a.lines.length>500)throw Error("Select at least one employee and attendance status.");
  const seen=new Set<string>(),updates=a.lines.map((r:Entry)=>{
   const e=employees.find(x=>x.id===r.employeeId);if(!e||seen.has(e.id)||(!e.active&&!records.some(x=>x.employeeId===e.id&&x.date===date)))throw Error("Invalid or duplicate employee.");seen.add(e.id);
   if(!statuses.includes(r.status)||!["Day","Night","Other"].includes(r.shift))throw Error("Select attendance status and shift.");
   let inTime=txt(r.inTime,5),outTime=txt(r.outTime,5),workedMinutes:number|undefined;
   if(["Present","Half Day"].includes(r.status)){
    if(inTime&&outTime){const start=minutes(inTime),end=minutes(outTime);workedMinutes=(end-start+1440)%1440;if(workedMinutes===0)throw Error("In and out time cannot be identical.");}
    else if(inTime)minutes(inTime);else if(outTime)minutes(outTime);
   }else{inTime="";outTime=""}
   const old=records.find(x=>x.employeeId===e.id&&x.date===date);
   const record:Attendance={id:old?.id||crypto.randomUUID(),employeeId:e.id,name:e.name,team:e.team,date,shift:r.shift,status:r.status,inTime,outTime,workedMinutes,remarks:txt(r.remarks,250),enteredBy,updatedAt:new Date().toISOString()};
   return {old,record};
  });for(const {old,record} of updates){if(old)Object.assign(old,record);else records.unshift(record)}return;
 }
 throw Error("Unknown attendance action.");
}
