import {isOwner,response} from "../../../lib/state-server";
// Transcribed from the supplied 06-02-2024 HMI photos; owner-only reference, never activated automatically.
export async function GET(req:Request){
 if(!(await isOwner(req)))return response({error:"Factory access only."},403);
 return response({source:"13LTR B BODY · 540 g · 06-02-2024",productG:540,parameters:{
 coolingSec:10,hydraulicPressure:175,injectionOn:"ON",fillTimeLimit:10,transferPos:5,fillProfile:3,transferOption:1,
 injPos3:18,injPos2:170,injSpeed2:75,injSpeed1:55,injPressure3:80,injPressure2:120,injPressure1:95,
 holdSpeed:30,holdProfile:1,holdingSec:2.5,holdPressure:70,preSuckBack:0,refillSpeed:240,refillBackPressure:20,manualBackPressure:0,suckBackProfile:1,shotSize:182,postSuckBack:5,
 tempNoz:215,tempZ1:235,tempZ2:230,tempZ3:230,tempZ4:225,tempZ5:200,tempFeed:30,tempOil:30,
 ...Object.fromEntries(["Noz","Z1","Z2","Z3","Z4","Z5","Feed","Oil"].flatMap(z=>[["tolPlus"+z,20],["tolMinus"+z,20]])),
 copyTol:20,copyTolOn:"OFF",soakTime:5,softStart:"OFF",softTempLimit:10,softOutput:50,machineStopTol:100,autoStartup:"OFF",startupDay:0,startupHour:0,startupMinute:0,startupNozzle:0,startupBarrel:0,autoStandby:"OFF",standbyMode:0,standbyDelay:0,standbyNozzle:0,standbyBarrel:0,
 closeProfile:2,closePos2:350,safetyPos1:272,safetyPos2:262,tonnagePos:252.9,closeSpeed1:500,closeSpeed2:300,safetySpeed:20,closePressure1:100,safetyPressure1:20,safetyPressure2:20,clampTonnage:250,safetyTime:2,
 openProfile:2,openLimit:820,slowOpenPos:810,openPos2:700,openPos1:260,slowOpenSpeed:25,openSpeed2:350,openSpeed1:550,breakAwaySpeed:80,openPressure:50,
 ejectPulses:1,stayForward:"OFF",ejectFwdPos:0,ejectFwdLimit:5,ejectFwdLeftSpeed:0,ejectFwdSpeed:0,ejectFwdLeftPressure:0,ejectFwdPressure:0,ejectRetLimit:5,ejectRetPos:5,ejectPulseLimit:0,ejectRetLimitSpeed:0,ejectRetSpeed:0,ejectRetLimitPressure:0,ejectRetPressure:0,
 air1:"ON",air2:"ON",airStart1:252,airStart2:800,airDelay1:0,airDelay2:0,airTime1:0.5,airTime2:1
 }});
}
