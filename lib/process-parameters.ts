import type {Entry} from "./operations";
export type Value=number|string;
export type Values=Record<string,Value>;
type Cell={key:string;choices?:string[]};
type Row={label:string;cells:(Cell|null)[]};
type Block={title:string;columns:string[];rows:Row[]};
type Group={title:string;blocks:Block[]};
const cell=(key:string,choices?:string[]):Cell=>({key,choices});
const row=(label:string,...cells:(Cell|null)[]):Row=>({label,cells});
const block=(title:string,columns:string[],rows:Row[]):Block=>({title,columns,rows});
const onoff=["ON","OFF"];
const single=(title:string,rows:Row[])=>block(title,["Set value"],rows);
export const processGroups:Group[]=[
 {title:"INJ / REFILL",blocks:[
  single("Cooling & injection", [row("Cooling time (s)",cell("coolingSec")),row("Hydraulic melt pressure (bar)",cell("hydraulicPressure")),row("Injection",cell("injectionOn",onoff)),row("Fill time limit (s)",cell("fillTimeLimit")),row("Transfer position (mm)",cell("transferPos")),row("Fill profile",cell("fillProfile")),row("Injection transfer option",cell("transferOption"))]),
  block("Fill / Injection",["Stage 3","Stage 2","Stage 1"],[row("Position (mm)",cell("injPos3"),cell("injPos2"),cell("injPos1")),row("Speed (mm/s)",cell("injSpeed3"),cell("injSpeed2"),cell("injSpeed1")),row("Pressure (bar)",cell("injPressure3"),cell("injPressure2"),cell("injPressure1"))]),
  single("Pack / hold",[row("Pack / hold speed (mm/s)",cell("holdSpeed")),row("Profile",cell("holdProfile")),row("Time (s)",cell("holdingSec")),row("Pressure (bar)",cell("holdPressure"))]),
  single("Refill / suck back",[row("Suck back (before refill, mm)",cell("preSuckBack")),row("Refill speed (rpm)",cell("refillSpeed")),row("Back pressure (bar)",cell("refillBackPressure")),row("Manual back pressure (bar)",cell("manualBackPressure")),row("Suck back profile",cell("suckBackProfile")),row("Shot size (mm)",cell("shotSize")),row("Suck back (after refill, mm)",cell("postSuckBack"))])
 ]},
 {title:"TEMP",blocks:[
  block("Barrel, nozzle, feed & oil",["NOZ","Zone 1","Zone 2","Zone 3","Zone 4","Zone 5","Feed","Oil"],["Set (°C)","Tol+ (°C)","Tol− (°C)"].map((l,i)=>row(l,...["Noz","Z1","Z2","Z3","Z4","Z5","Feed","Oil"].map(z=>cell(["temp","tolPlus","tolMinus"][i]+z))))),
  single("Heating / soft start",[row("Copy tolerance (°C)",cell("copyTol")),row("Copy tolerance enable",cell("copyTolOn",onoff)),row("Soak time (min)",cell("soakTime")),row("Soft start",cell("softStart",onoff)),row("Temperature limit (°C)",cell("softTempLimit")),row("Output (%)",cell("softOutput")),row("Machine stop tolerance (°C)",cell("machineStopTol"))]),
  single("Auto startup / standby", [row("Auto startup",cell("autoStartup",onoff)),row("Startup day (Sun = 1)",cell("startupDay")),row("Startup hour",cell("startupHour")),row("Startup minute",cell("startupMinute")),row("Startup nozzle (°C)",cell("startupNozzle")),row("Startup barrel (°C)",cell("startupBarrel")),row("Auto standby",cell("autoStandby",onoff)),row("Standby mode",cell("standbyMode")),row("Standby delay (min)",cell("standbyDelay")),row("Standby nozzle (°C)",cell("standbyNozzle")),row("Standby barrel (°C)",cell("standbyBarrel"))])
 ]},
 {title:"CLAMP",blocks:[
  single("Close",[row("Close profile",cell("closeProfile"))]),
  block("Close / mould safety / tonnage",["Close 1","Close 2","Safety 1","Safety 2","Tonnage"],[row("Position (mm)",cell("closePos1"),cell("closePos2"),cell("safetyPos1"),cell("safetyPos2"),cell("tonnagePos")),row("Speed (mm/s)",cell("closeSpeed1"),cell("closeSpeed2"),cell("safetySpeed"),null,null),row("Pressure (bar) / force (ton)",cell("closePressure1"),null,cell("safetyPressure1"),cell("safetyPressure2"),cell("clampTonnage")),row("Time limit (s)",null,null,cell("safetyTime"),null,null)]),
  single("Open",[row("Open profile",cell("openProfile"))]),
  block("Open",["Open limit","Slow open","Stage 2","Stage 1","Break away"],[row("Position (mm)",cell("openLimit"),cell("slowOpenPos"),cell("openPos2"),cell("openPos1"),null),row("Speed (mm/s)",null,cell("slowOpenSpeed"),cell("openSpeed2"),cell("openSpeed1"),cell("breakAwaySpeed")),row("Pressure (bar)",null,null,null,cell("openPressure"),null)])
 ]},
 {title:"EJECT / AIR",blocks:[
  single("Features",[row("Pulses",cell("ejectPulses")),row("Stay forward",cell("stayForward",onoff))]),
  block("Hydraulic eject - forward",["Left column","Stage 1","Limit"],[row("Position (mm)",null,cell("ejectFwdPos"),cell("ejectFwdLimit")),row("Speed (mm/s)",cell("ejectFwdLeftSpeed"),cell("ejectFwdSpeed"),null),row("Pressure (bar)",cell("ejectFwdLeftPressure"),cell("ejectFwdPressure"),null)]),
  block("Hydraulic eject - retract",["Limit","Stage 1","Pulse limit"],[row("Position (mm)",cell("ejectRetLimit"),cell("ejectRetPos"),cell("ejectPulseLimit")),row("Speed (mm/s)",cell("ejectRetLimitSpeed"),cell("ejectRetSpeed"),null),row("Pressure (bar)",cell("ejectRetLimitPressure"),cell("ejectRetPressure"),null)]),
  block("Air ejection",["Air 1","Air 2"],[row("Air",cell("air1",onoff),cell("air2",onoff)),row("Start position (mm)",cell("airStart1"),cell("airStart2")),row("Delay time (s)",cell("airDelay1"),cell("airDelay2")),row("On time (s)",cell("airTime1"),cell("airTime2"))])
 ]}
];
export const parameterList=processGroups.flatMap(g=>g.blocks.flatMap(b=>b.rows.flatMap(r=>r.cells.flatMap((c,i)=>c?[{...c,label:g.title+" · "+b.title+" · "+r.label+(b.columns.length>1?" · "+b.columns[i]:"")}]:[]))));
export const monitorFields=[{key:"cycleCount",label:"Cycle count"},{key:"fillTime",label:"Fill time (s)"},{key:"refillTime",label:"Refill time (s)"},{key:"iuForward",label:"IU forward time (s)"},{key:"iuRetract",label:"IU retract time (s)"},{key:"transfer",label:"Actual transfer position (mm)"},{key:"cushion",label:"Cushion position (mm)"}];
const has=(v:unknown)=>v!==undefined&&v!==null&&v!=="";
export function readParameters(raw:unknown):Values{
 if(raw==null)return {};
 if(typeof raw!=="object"||Array.isArray(raw))throw Error("Invalid process parameter form.");
 const record=raw as Record<string,unknown>,out:Values={};
 for(const f of parameterList){
  const v=record[f.key];if(!has(v))continue;
  if(f.choices){if(typeof v!=="string"||!f.choices.includes(v))throw Error("Invalid "+f.label);out[f.key]=v;}
  else {if((typeof v!=="number"&&typeof v!=="string")||String(v).trim()==="")throw Error("Invalid "+f.label);const n=Number(v);if(!Number.isFinite(n)||n<0||n>1e9)throw Error("Invalid "+f.label);out[f.key]=n;}
 }
 return out;
}
export function standardParameters(std?:Entry):Values{
 // Old text-only standards stay backward-compatible. Only new structured values require run verification.
 return std?.parameters||{};
}
export function equalParameter(a:Value|undefined,b:Value|undefined){return typeof a==="number"?Number(b)===a:String(a)===String(b)}
export function differences(standard:Values,actual:Values){
 return parameterList.filter(f=>has(standard[f.key])&&has(actual[f.key])&&!equalParameter(standard[f.key],actual[f.key]));
}
export function captureRun(a:Entry,std?:Entry):Entry {
 const standard=standardParameters(std),actual=readParameters(a.processActual);
 const configured=Object.keys(standard);
 const missing=configured.filter(k=>!has(actual[k]));
 const deviations=differences(standard,actual);
 const reason=String(a.processReason??"").trim().slice(0,500);
 if(missing.length)throw Error("Record all "+configured.length+" configured process values. "+missing.length+" missing.");
 if(a.processCaptureRequired&&!["Day","Night","Other"].includes(a.shift))throw Error("Select production shift.");
 if(a.processCaptureRequired&&!Object.keys(actual).length&&!reason)throw Error("Enter actual process settings, or explain why settings are unavailable.");
 if((configured.length||(a.processCaptureRequired&&Object.keys(actual).length))&&a.processVerified!==true)throw Error("Confirm that the entered setpoints were checked on the machine.");
 if(deviations.length&&!reason)throw Error("Enter the reason for changed process parameters.");
 const monitor:Values={};
 for(const f of monitorFields){const v=a.processMonitor?.[f.key];if(!has(v))continue;const n=Number(v);if(!Number.isFinite(n)||n<0||n>1e12||(f.key==="cycleCount"&&!Number.isSafeInteger(n)))throw Error("Invalid "+f.label);monitor[f.key]=n;}
 return {processActual:actual,processMonitor:monitor,processVerified:a.processVerified===true,processReason:reason,processDeviationKeys:deviations.map(f=>f.key),processStatus:configured.length?(deviations.length?"Changed":"Matches standard"):Object.keys(actual).length?"No detailed standard":reason?"Settings unavailable":"Not recorded",shift:String(a.shift??"").trim().slice(0,40),batchRef:String(a.batchRef??"").trim().slice(0,100),actualMaterial:String(a.actualMaterial??"").trim().slice(0,150)};
}
