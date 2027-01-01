import type {State} from "./operations";
import {shippingStates} from "./primary-discounts";

export type RuleType="DD"|"SID"|"SKU"|"QD"|"FD";
export type DiscountRule={id:string;version:number;name:string;type:RuleType;percent:number;distributorId:string;state:string;code:string;color:string;threshold:number;thresholdType:">"|">=";start:string;end:string;noExpiry:boolean;status:"active"|"inactive"|"archived";remarks:string;createdBy:string;createdAt:string;modifiedBy:string;modifiedAt:string;schemeId?:string};
export type RuleAudit={id:string;at:string;actor:string;action:string;ruleId:string;before:DiscountRule|null;after:DiscountRule|null;beforeSettings?:unknown;afterSettings?:unknown;reason:string};
export type FreightSettings={automatic:boolean;mode:"all"|"full"|"part";outOfState:boolean;minimumValuePaise:number;minimumWeightKg:number;distributorIds:string[];states:string[];start:string;end:string;noExpiry:boolean};
export type DiscountConfig={version:number;enabled:boolean;activationAt:string;freight:FreightSettings;rules:DiscountRule[];audit:RuleAudit[];groups?:import("./discount-scheme-groups").DiscountScheme[]};
export const DISCOUNT_ENGINE_VERSION="PRIMARY_DISCOUNTS_V2";
export const emptyDiscountConfig=():DiscountConfig=>({version:0,enabled:false,activationAt:"",freight:{automatic:true,mode:"all",outOfState:false,minimumValuePaise:0,minimumWeightKg:0,distributorIds:[],states:[],start:"",end:"",noExpiry:true},rules:[],audit:[],groups:[]});
export const discountConfig=(s:State)=>s.discountV2||emptyDiscountConfig();
export const indiaDate=(at=new Date())=>{const parts=new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(at);const value=(part:string)=>parts.find(x=>x.type===part)?.value||"";return `${value("year")}-${value("month")}-${value("day")}`};
function fail(ok:unknown,message:string):asserts ok{if(!ok)throw Error(message)}
const date=(x:unknown,label:string)=>{const v=String(x||"");fail(/^\d{4}-\d{2}-\d{2}$/.test(v)&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v,`Choose a valid ${label}.`);return v};
const text=(x:unknown,max:number)=>{const v=String(x||"").trim();fail(v.length<=max,"Field is too long.");return v};
const percentage=(x:unknown)=>{fail(x!==""&&x!==null&&x!==undefined,"Enter a discount percentage.");const n=Number(x);fail(Number.isFinite(n)&&n>=0&&n<=100&&Math.abs(n*100-Math.round(n*100))<1e-7,"Percentage must be 0–100 with up to two decimals.");return n};
export const ruleStatus=(r:DiscountRule,today=indiaDate())=>r.status!=="active"?r.status:today<r.start?"scheduled":!r.noExpiry&&today>r.end?"expired":"active";
export const ruleActive=(r:DiscountRule,today=indiaDate())=>ruleStatus(r,today)==="active";
export const engineActive=(s:State,at=new Date())=>{const c=discountConfig(s);return c.enabled&&!!c.activationAt&&Date.parse(c.activationAt)<=at.getTime()};
export const pricingVersion=(s:State)=>engineActive(s)?DISCOUNT_ENGINE_VERSION:"PRIMARY_UNDISCOUNTED_V1";
// The same type and target may be scheduled sequentially, but may not overlap.
function conflict(a:DiscountRule,b:DiscountRule){if(a.id===b.id||a.type!==b.type||a.status!=="active"||b.status!=="active")return false;
 const target=(r:DiscountRule)=>JSON.stringify([r.type,r.distributorId,r.state,r.code,r.color,r.type==="QD"?r.threshold+(r.thresholdType===">"?1:0):null]);
 return target(a)===target(b)&&a.start<=(b.noExpiry?"9999-12-31":b.end)&&b.start<=(a.noExpiry?"9999-12-31":a.end);
}
export function validateRule(raw:Partial<DiscountRule>,s:State,distributorIds:string[],actor:string,previous?:DiscountRule):DiscountRule{
 fail(raw&&typeof raw==="object"&&!Array.isArray(raw),"Invalid discount rule.");
 const type=raw.type;fail(["DD","SID","SKU","QD","FD"].includes(String(type)),"Select a discount type.");
 fail(!previous||previous.type===type,"A rule's discount type cannot change; create a new rule and archive the old one.");
 const code=text(raw.code,60),color=text(raw.color,80),state=text(raw.state,80),distributorId=text(raw.distributorId,100);
 const product=s.products.find(p=>p.code===code);
 fail(!distributorId||distributorIds.includes(distributorId),"Select a current distributor from the master.");
 fail(!state||shippingStates.includes(state as typeof shippingStates[number]),"Select a valid Indian state.");
 if(type==="DD")fail(!code&&!color&&!state,"DD applies to a distributor or the default only.");
 if(type==="SID")fail(!!product&&!color&&!state&&!distributorId,"SID needs a valid Item Master SKU.");
 if(type==="SKU")fail(!!product&&!!color&&product.colors.includes(color)&&!state&&!distributorId,"Select an existing SKU and one of its colours.");
 if(type==="QD")fail(!!product&&!color&&!state&&!distributorId,"QD needs a valid SKU.");
 if(type==="FD")fail(!code&&!color&&!!(state||distributorId)&&!(state&&distributorId),"FD needs either a state or a distributor override.");
 if(type==="QD")fail((raw.threshold as unknown)!==""&&raw.threshold!==null&&raw.threshold!==undefined,"Enter a QD BDL threshold.");
 const threshold=type==="QD"?Number(raw.threshold):0;
 fail(type!=="QD"||Number.isSafeInteger(threshold)&&threshold>=0&&threshold<=100000,"QD threshold must be a whole BDL quantity.");
 const thresholdType=type==="QD"&&raw.thresholdType===">="?">=":">";
 const start=date(raw.start,"start date"),noExpiry=raw.noExpiry===true,end=noExpiry?"":date(raw.end,"end date");fail(noExpiry||end>=start,"End date must not precede start date.");
 const status=raw.status;fail(["active","inactive","archived"].includes(String(status)),"Select a valid rule status.");
 const now=new Date().toISOString();const r:DiscountRule={id:previous?.id||crypto.randomUUID(),version:(previous?.version||0)+1,name:text(raw.name,120)||type+" scheme",type:type!,percent:percentage(raw.percent),distributorId,state,code,color,threshold,thresholdType,start,end,noExpiry,status:status!,remarks:text(raw.remarks,500),createdBy:previous?.createdBy||actor,createdAt:previous?.createdAt||now,modifiedBy:actor,modifiedAt:now};
 fail(!discountConfig(s).rules.some(other=>conflict(r,other)),"Overlapping active rule already exists for this target and period.");
 return r;
}
export function validateFreight(raw:unknown,s:State,ids:string[]):FreightSettings{
 fail(raw&&typeof raw==="object"&&!Array.isArray(raw),"Invalid freight settings.");const a=raw as Record<string,unknown>;
 fail(typeof a.automatic==="boolean"&&typeof a.outOfState==="boolean"&&["all","full","part"].includes(String(a.mode)),"Invalid freight application settings.");
 const list=(v:unknown,label:string,allowed:string[])=>{fail(Array.isArray(v)&&v.length<=100&&v.every(x=>typeof x==="string"&&allowed.includes(x)),`Invalid ${label}.`);return [...new Set(v as string[])]};
 const minimumValuePaise=Number(a.minimumValuePaise),minimumWeightKg=Number(a.minimumWeightKg);
 fail(Number.isSafeInteger(minimumValuePaise)&&minimumValuePaise>=0&&minimumValuePaise<=1e12,"Invalid minimum dispatch value.");
 fail(Number.isFinite(minimumWeightKg)&&minimumWeightKg>=0&&minimumWeightKg<=1e9,"Invalid minimum weight.");
 const start=a.start?date(a.start,"freight start date"):"",noExpiry=a.noExpiry!==false,end=noExpiry?"":date(a.end,"freight end date");fail(!start||noExpiry||end>=start,"Freight eligibility end date precedes the start date.");
 return {automatic:a.automatic as boolean,mode:a.mode as FreightSettings["mode"],outOfState:a.outOfState as boolean,minimumValuePaise,minimumWeightKg,distributorIds:list(a.distributorIds,"distributor selection",ids),states:list(a.states,"state selection",[...shippingStates]),start,end,noExpiry};
}
export function recordAudit(config:DiscountConfig,actor:string,action:string,before:DiscountRule|null,after:DiscountRule|null,reason="",settings?:{before:unknown;after:unknown},groupId?:string){
 config.audit.unshift({id:crypto.randomUUID(),at:new Date().toISOString(),actor,action,ruleId:groupId||after?.id||before?.id||"settings",before:before?structuredClone(before):null,after:after?structuredClone(after):null,...(settings?{beforeSettings:structuredClone(settings.before),afterSettings:structuredClone(settings.after)}:{}),reason});config.version++;
}
// Only use an exact Indian state name or a last comma-delimited state component; do not infer by city.
export function registeredState(city:string){const part=city.trim().split(",").at(-1)?.trim().toLowerCase();return shippingStates.find(x=>x.toLowerCase()===part)||"";}