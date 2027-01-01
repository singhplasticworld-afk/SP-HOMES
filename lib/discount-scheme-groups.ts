import type {State} from "./operations";
import {recordAudit,validateRule,type DiscountConfig,type DiscountRule} from "./discount-v2";

export type GroupType="SID"|"SKU"|"QD";
export type DiscountScheme={id:string;requestId:string;requestFingerprint?:string;version:number;type:GroupType;name:string;percent:number;categoryKeys:string[];productCodes:string[];color:string;threshold:number;thresholdType:">"|">=";start:string;end:string;noExpiry:boolean;status:DiscountRule["status"];remarks:string;ruleIds:string[];createdBy:string;createdAt:string;modifiedBy:string;modifiedAt:string};
export type SchemeInput=Partial<DiscountScheme>&{colors?:unknown;colourIds?:unknown;colorIds?:unknown;productIds?:unknown};
export const SCHEME_SAFE_PAYLOAD_BYTES=750_000;
export function schemeCapacity(state:State,config:DiscountConfig){const bytes=new TextEncoder().encode(JSON.stringify({...state,discountV2:config})).length;return {bytes,limit:SCHEME_SAFE_PAYLOAD_BYTES,ok:bytes<=SCHEME_SAFE_PAYLOAD_BYTES,reason:bytes<=SCHEME_SAFE_PAYLOAD_BYTES?"":`This selection would exceed safe grouped-scheme storage (${Math.ceil(bytes/1000)} KB needed; ${Math.ceil(SCHEME_SAFE_PAYLOAD_BYTES/1000)} KB limit). Choose fewer existing SKUs or split the offer into smaller grouped schemes.`}}
function fail(condition:unknown,message:string):asserts condition{if(!condition)throw Error(message)}
const codeKey=(v:unknown)=>typeof v==="string"?v.trim():"";
const own=(v:object,key:string)=>Object.prototype.hasOwnProperty.call(v,key);
const codeList=(raw:unknown,max:number,label:string)=>{fail(Array.isArray(raw)&&raw.length>=1&&raw.length<=max,`Choose 1–${max} existing ${label}.`);const values=(raw as unknown[]).map(codeKey);fail(values.every(Boolean)&&new Set(values).size===values.length,`Select each existing ${label} only once.`);return values};
function scope(raw:SchemeInput,state:State){
 fail(raw&&typeof raw==="object"&&!Array.isArray(raw),"Invalid grouped discount scheme.");
 fail(typeof raw.type==="string"&&["SID","SKU","QD"].includes(raw.type),"Choose SID, SKU colour or QD for a grouped scheme.");
 fail(typeof raw.name==="string"&&!!raw.name.trim(),"Enter a scheme name as text.");
 fail(typeof raw.percent==="number"&&Number.isFinite(raw.percent)&&raw.percent>=0&&raw.percent<=100,"Enter an approved numeric discount percentage from 0 to 100.");
 fail(typeof raw.status==="string"&&["active","inactive","archived"].includes(raw.status),"Choose active, inactive or archived status.");
 fail(typeof raw.noExpiry==="boolean","Choose a valid No Expiry value.");
 fail(typeof raw.start==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(raw.start)&&typeof raw.end==="string","Enter dates in YYYY-MM-DD format.");
 fail(raw.remarks===undefined||typeof raw.remarks==="string","Internal remarks must be text.");
 fail(raw.type!=="QD"||(typeof raw.threshold==="number"&&Number.isSafeInteger(raw.threshold)&&raw.threshold>=0&&[">",">="].includes(raw.thresholdType||"")),"Enter an existing QD BDL threshold and one valid comparison type.");
 fail(!own(raw,"colors")&&!own(raw,"colourIds")&&!own(raw,"colorIds"),"Exactly one colour must be selected; colour lists are not supported.");
 const productCodes=codeList(raw.productCodes,2000,"SKU"),products=productCodes.map(code=>state.products.find(p=>p.code===code));
 fail(products.every(Boolean),"An Item Master SKU is unavailable. Review selected items.");
 fail(Array.isArray(raw.categoryKeys)&&raw.categoryKeys.length<=100,"Choose existing categories from Item Master.");
 const known=new Set(state.products.map(p=>p.category).filter(Boolean));
 const categoryKeys=(raw.categoryKeys as unknown[]).map(codeKey);
 fail(categoryKeys.every(key=>known.has(key))&&new Set(categoryKeys).size===categoryKeys.length,"Choose each existing category only once.");
 const color=codeKey(raw.color);
 fail(typeof raw.color==="string"&&(raw.type==="SKU"?!!color&&state.colors.includes(color):!color),"SKU Colour Discount needs exactly one existing colour; SID and QD use no colour.");
 return {productCodes,categoryKeys,color};
}
export const schemeFingerprint=(raw:SchemeInput)=>JSON.stringify({type:raw.type,name:raw.name,percent:raw.percent,categoryKeys:raw.categoryKeys,productCodes:raw.productCodes,color:raw.color,threshold:raw.threshold,thresholdType:raw.thresholdType,start:raw.start,end:raw.end,noExpiry:raw.noExpiry,status:raw.status,remarks:raw.remarks});
const ruleInput=(group:SchemeInput,code:string,color:string):Partial<DiscountRule>=>({type:group.type,name:group.name,percent:group.percent,code,color:group.type==="SKU"?color:"",distributorId:"",state:"",threshold:group.type==="QD"?group.threshold:0,thresholdType:group.type==="QD"?group.thresholdType:">",start:group.start,end:group.end,noExpiry:group.noExpiry,status:group.status,remarks:group.remarks});
function overlap(rule:Partial<DiscountRule>,other:DiscountRule,ignoreId?:string){
 if(other.id===ignoreId||other.type!==rule.type||other.code!==rule.code||other.color!==rule.color||other.status!=="active")return false;
 if(rule.type==="QD"&&other.threshold+(other.thresholdType===">"?1:0)!==Number(rule.threshold)+(rule.thresholdType===">"?1:0))return false;
 return String(rule.start)<=(other.noExpiry?"9999-12-31":other.end)&&other.start<=(rule.noExpiry?"9999-12-31":String(rule.end));
}
export function previewScheme(raw:SchemeInput,state:State,config:DiscountConfig,ids:string[],actor:string){
 const {productCodes,categoryKeys,color}=scope(raw,state),old=raw.id?(config.groups||[]).find(g=>g.id===raw.id):undefined;
 if(raw.id&&!old)throw Error("Scheme no longer exists. Reload before previewing.");
 const eligible:string[]=[],ineligible:{code:string;name:string;reason:string}[]=[],conflicts:{code:string;name:string;percent:number;start:string;end:string;ruleId:string}[]=[];
 for(const code of productCodes){const product=state.products.find(p=>p.code===code)!;
  if(raw.type==="SKU"&&!product.colors.includes(color)){ineligible.push({code,name:product.name,reason:`${color} is not configured for this item in Item Master.`});continue}
  eligible.push(code);
  const probe=ruleInput({...raw,status:"active"},code,color),oldId=old?.ruleIds.map(id=>config.rules.find(r=>r.id===id)).find(r=>r?.code===code)?.id;
  const match=config.rules.find(r=>overlap(probe,r,oldId));
  if(match)conflicts.push({code,name:match.name,percent:match.percent,start:match.start,end:match.noExpiry?"No expiry":match.end,ruleId:match.id});
 }
 if(eligible.length){try{validateRule(ruleInput({...raw,status:"inactive"},eligible[0],color),{...state,discountV2:config},ids,actor)}catch(e){throw Error(e instanceof Error?e.message:"Invalid scheme settings.")}}
 return {eligible,ineligible,conflicts,categoryKeys,color,selected:productCodes.length};
}
export function saveScheme(raw:SchemeInput,state:State,config:DiscountConfig,ids:string[],actor:string,reason:string){
 const {productCodes,categoryKeys,color}=scope(raw,state),groups=config.groups??=[],previous=raw.id?groups.find(g=>g.id===raw.id):undefined;
 if(raw.id&&!previous)throw Error("Scheme changed. Reload before editing.");
 if(previous&&(typeof raw.version!=="number"||!Number.isSafeInteger(raw.version)||raw.version!==previous.version))throw Error("Scheme version changed. Reload before editing.");
 if(previous?.status==="archived")throw Error("Archived grouped schemes are read-only. Duplicate this scheme into a new inactive draft instead.");
 if(previous&&previous.type!==raw.type)throw Error("Scheme type cannot change. Duplicate into a new scheme instead.");
 const requestId=previous?.requestId||codeKey(raw.requestId);
 fail(previous||/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(requestId),"Invalid scheme request identifier.");
 if(!previous&&(config.groups||[]).some(g=>g.requestId===requestId))throw Error("This scheme request identifier was already saved. Review the existing scheme before retrying.");
 const preview=previewScheme(raw,state,config,ids,actor);
 if(preview.ineligible.length)throw Error(`${preview.ineligible.length} selected items do not have ${color}. Remove ineligible items or change the colour.`);
 if(raw.status==="active"&&preview.conflicts.length)throw Error(`${preview.conflicts.length} selected items overlap existing active rules: ${preview.conflicts.slice(0,5).map(x=>`${x.code} (${x.name} ${x.percent}%, ${x.start}–${x.end})`).join(", ")}${preview.conflicts.length>5?"…":""}. Save as an inactive draft or change the scope/dates before activation.`);
 const id=previous?.id||crypto.randomUUID(),now=new Date().toISOString(),newIds:string[]=[],existingIds=new Set(previous?.ruleIds||[]);
 for(const code of productCodes){
  const old=config.rules.find(r=>existingIds.has(r.id)&&r.code===code);
  if(old&&old.schemeId!==id)throw Error("Linked scheme rule changed. Reload before saving.");
  const rule={...validateRule(ruleInput(raw,code,color),{...state,discountV2:config},ids,actor,old),schemeId:id};
  if(old)config.rules[config.rules.indexOf(old)]=rule;else config.rules.push(rule);
  recordAudit(config,actor,old?"Scheme child updated":"Scheme child created",old||null,rule,reason,undefined,id);newIds.push(rule.id);
 }
 for(const oldId of existingIds){if(newIds.includes(oldId))continue;const old=config.rules.find(r=>r.id===oldId&&r.schemeId===id);if(!old)throw Error("Linked scheme rule changed. Reload before saving.");const archived={...old,status:"archived" as const,version:old.version+1,modifiedBy:actor,modifiedAt:now};config.rules[config.rules.indexOf(old)]=archived;recordAudit(config,actor,"Scheme child removed",old,archived,reason,undefined,id)}
 const first=config.rules.find(r=>r.id===newIds[0])!;
 const next:DiscountScheme={id,requestId,requestFingerprint:previous?.requestFingerprint||schemeFingerprint(raw),version:(previous?.version||0)+1,type:raw.type!,name:first.name,percent:first.percent,categoryKeys,productCodes,color,threshold:first.threshold,thresholdType:first.thresholdType,start:first.start,end:first.end,noExpiry:first.noExpiry,status:first.status,remarks:first.remarks,ruleIds:newIds,createdBy:previous?.createdBy||actor,createdAt:previous?.createdAt||now,modifiedBy:actor,modifiedAt:now};
 if(previous)groups[groups.indexOf(previous)]=next;else groups.unshift(next);config.groups=groups;
 recordAudit(config,actor,previous?"Scheme updated":"Scheme created",null,null,reason,{before:previous||null,after:next},id);
 return next;
}