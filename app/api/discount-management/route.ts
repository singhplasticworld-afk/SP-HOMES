import {env} from "cloudflare:workers";
import {response,getState,saveState,isOwner} from "../../../lib/state-server";
import {sameOrigin,activeAccounts} from "../../../lib/distributor-auth";
import {discountConfig,emptyDiscountConfig,recordAudit,validateRule,validateFreight,type DiscountRule} from "../../../lib/discount-v2";
import {shippingStates} from "../../../lib/primary-discounts";
import {productPhoto} from "../../../lib/product-photo-source";
import {ADMIN_USERNAME} from "../../../lib/admin-auth";

export async function GET(req:Request){
 if(!await isOwner(req))return response({error:"Admin access only."},403);
 try{const [{state,revision},distributors]=await Promise.all([getState(),activeAccounts()]);return response({revision,settings:discountConfig(state),distributors,states:shippingStates,products:state.products.map(p=>({code:p.code,name:p.name,category:p.category,size:p.size,description:p.description,pack:p.pack,colors:p.colors,dealerRate:p.dealerRate,...productPhoto({code:p.code,photoId:p.photoId})})),orders:state.orders.map(o=>({id:o.id,ref:o.ref,date:o.date,party:o.party,city:o.city,submitter:o.submitter,code:o.code,color:o.color,pcs:o.pcs,pricingVersion:o.pricingVersion,discountV2:o.discountV2,remaining:o.remaining})),dispatch:(state.dispatchPlans||[]).filter(p=>p.status==="Dispatched"&&p.freightV2).map(p=>({id:p.id,date:p.actualDate||state.dispatch.find(d=>d.dispatchPlanId===p.id)?.date||p.freightV2?.transactionDate||p.dispatchedAt,confirmedAt:p.dispatchedAt,ref:p.ref,party:p.party,orderRef:p.orderRef,freightV2:p.freightV2}))});}
 catch{return response({error:"Discount settings unavailable."},503)}
}
export async function POST(req:Request){
 if(!sameOrigin(req))return response({error:"Invalid request origin."},403);
 if(!await isOwner(req))return response({error:"Admin access only."},403);
 try{
  const body=await req.json() as Record<string,unknown>;
  const [{state,revision},distributors]=await Promise.all([getState(),activeAccounts()]);
  if(body.revision!==revision)return response({error:"Discount settings changed. Reload and retry.",revision},409);
  const config=structuredClone(state.discountV2||emptyDiscountConfig()),ids=distributors.map(d=>d.id),action=String(body.action||""),reason=String(body.reason||"").trim(),actor=ADMIN_USERNAME;let importResult:Record<string,number>={};
  if(action==="validateImport"||action==="importRules"){
   if(!Array.isArray(body.rules)||body.rules.length<1||body.rules.length>500)throw Error("Choose 1–500 imported rules.");
   const errors:{row:number;error:string}[]=[];let accepted=0,updated=0,skipped=0;
   for(const [index,raw] of body.rules.entries()){
    try{const input=raw as Partial<DiscountRule>&{operation?:string};if(!input||typeof input!=="object"||Array.isArray(input))throw Error("Invalid import row.");
     if(input.operation&&input.operation!=="update")throw Error("Operation must be blank (create) or update.");
     const old=input.operation==="update"?config.rules.find(r=>r.id===input.id):undefined;
     if(input.operation==="update"&&(!old||Number(input.version)!==old.version))throw Error("Rule ID or version changed. Export and review the latest master before updating.");
     if(input.operation!=="update"&&input.id&&config.rules.some(r=>r.id===input.id))throw Error("Existing Rule ID requires explicit update operation and current version.");
     const rule=validateRule(input,{...state,discountV2:config},ids,actor,old);
     if(old){const keys:(keyof DiscountRule)[]=["name","type","percent","distributorId","state","code","color","threshold","thresholdType","start","end","noExpiry","status","remarks"];
      if(keys.every(k=>old[k]===rule[k])){skipped++;continue}config.rules[config.rules.indexOf(old)]=rule;updated++;
     }else{config.rules.push(rule);accepted++}
     if(action==="importRules")recordAudit(config,actor,old?"Excel update":"Excel create",old||null,rule,reason);
    }
    catch(e){errors.push({row:index+2,error:e instanceof Error?e.message:"Invalid rule."});}
   }
   if(action==="validateImport")return response({accepted,rejected:errors.length,skipped,updated,errors});
   if(errors.length)return response({error:"Import contains invalid or conflicting rules. Correct the preview before saving.",accepted,rejected:errors.length,updated,skipped,errors},400);
   if(!accepted&&!updated)return response({revision,settings:discountConfig(state),accepted,updated,skipped});
   importResult={accepted,updated,skipped,rejected:0};
  }else if(action==="saveRuleBatch"){
   if(!Array.isArray(body.rules)||body.rules.length<2||body.rules.length>500)throw Error("Choose 2–500 existing items for a shared SID scheme.");
   const seen=new Set<string>();
   for(const raw of body.rules){
    if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Invalid SID item selection.");
    const input=raw as Partial<DiscountRule>;
    if(input.type!=="SID"||input.id||typeof input.code!=="string")throw Error("Choose existing SID items; existing rules cannot be overwritten in bulk.");
    let rule:DiscountRule;
    try{rule=validateRule(input,{...state,discountV2:config},ids,actor)}catch(e){throw Error(`${input.code}: ${e instanceof Error?e.message:"Invalid item rule."}`)}
    if(seen.has(rule.code))throw Error(`${rule.code}: Select each existing SID item only once.`);
    seen.add(rule.code);
    config.rules.push(rule);recordAudit(config,actor,"Bulk create SID",null,rule,reason);
   }
   importResult={created:seen.size};
  }else if(action==="saveRule"||action==="duplicateRule"){
   const raw=body.rule as Partial<DiscountRule>,old=action==="duplicateRule"?undefined:config.rules.find(r=>r.id===raw?.id);
   if(raw?.id&&action!=="duplicateRule"&&!old)throw Error("Rule changed or no longer exists. Reload before saving.");
   const rule=validateRule(raw,{...state,discountV2:config},ids,actor,old);
   if(old)config.rules[config.rules.indexOf(old)]=rule;else config.rules.unshift(rule);
   recordAudit(config,actor,action,old||null,rule,reason);
  }else if(action==="setStatus"||action==="bulkStatus"){
   const target=body.status;if(!["active","inactive","archived"].includes(String(target)))throw Error("Invalid rule status.");
   const requested=action==="setStatus"?[body.id]:body.ids;
   if(!Array.isArray(requested)||!requested.length||requested.length>500||requested.some(id=>typeof id!=="string"))throw Error("Select valid rules.");
   const unique=[...new Set(requested as string[])];if(unique.some(id=>!config.rules.some(r=>r.id===id)))throw Error("Rule changed. Reload before saving.");
   for(const id of unique){const old=config.rules.find(r=>r.id===id)!;if(old.status===target)continue;
    const rule=validateRule({...old,status:target as DiscountRule["status"]},{...state,discountV2:config},ids,actor,old);config.rules[config.rules.indexOf(old)]=rule;recordAudit(config,actor,action,old,rule,reason);
   }
  }else if(action==="saveFreight"){
   const next=validateFreight(body.freight,state,ids),before=structuredClone(config.freight);config.freight=next;recordAudit(config,actor,"Freight eligibility changed",null,null,reason,{before,after:next});
  }else if(action==="activation"){
   if(typeof body.enabled!=="boolean")throw Error("Choose whether the new engine is active.");
   if(body.enabled){const approved=(env as unknown as {SP_DISCOUNT_ACTIVATION_APPROVED?:string}).SP_DISCOUNT_ACTIVATION_APPROVED==="true";
    if(!approved)throw Error("Activation blocked until a verified production backup and explicit server-side approval are recorded.");
    if((env as unknown as {SP_DISCOUNT_TALLY_COMPATIBLE?:string}).SP_DISCOUNT_TALLY_COMPATIBLE!=="true")throw Error("Activation blocked until the existing Tally accounting contract is verified compatible with FD-before-GST treatment.");
    if(!state.discountArchive)throw Error("Archive the old discount policy before activating new rules.");
    if(!config.rules.some(r=>r.type==="DD"&&!r.distributorId&&r.status==="active"))throw Error("Configure a default DD rule before activation.");
   }
   const at=String(body.activationAt||"");if(body.enabled&&(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(at)||!Number.isFinite(Date.parse(at))))throw Error("Choose an effective activation date and time.");
   const before={enabled:config.enabled,activationAt:config.activationAt};config.enabled=body.enabled;config.activationAt=body.enabled?new Date(at).toISOString():config.activationAt;
   recordAudit(config,actor,"Activation changed",null,null,reason,{before,after:{enabled:config.enabled,activationAt:config.activationAt}});
  }else throw Error("Unknown discount-management action.");
  state.discountV2=config;
  if(!await saveState(state,revision))return response({error:"Discount settings changed. Reload and retry."},409);
  return response({revision:revision+1,settings:config,...importResult});
 }catch(e){return response({error:e instanceof Error?e.message:"Unable to update discount settings."},400)}
}