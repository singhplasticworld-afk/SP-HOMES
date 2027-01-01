import {env} from "cloudflare:workers";
import {response,getState,saveState,isOwner} from "../../../lib/state-server";
import {sameOrigin,activeAccounts} from "../../../lib/distributor-auth";
import {discountConfig,emptyDiscountConfig,recordAudit,validateRule,validateFreight,type DiscountRule} from "../../../lib/discount-v2";
import {shippingStates} from "../../../lib/primary-discounts";
import {productPhoto} from "../../../lib/product-photo-source";
import {ADMIN_USERNAME} from "../../../lib/admin-auth";
import {previewScheme,saveScheme,schemeCapacity,schemeFingerprint,type SchemeInput,type DiscountScheme} from "../../../lib/discount-scheme-groups";

export async function GET(req:Request){
 if(!await isOwner(req))return response({error:"Admin access only."},403);
 try{const [{state,revision},distributors]=await Promise.all([getState(),activeAccounts()]);return response({revision,settings:discountConfig(state),distributors,states:shippingStates,products:state.products.map(p=>({id:p.id||p.code,code:p.code,name:p.name,category:p.category,size:p.size,description:p.description,pack:p.pack,colors:p.colors,dealerRate:p.dealerRate,...productPhoto({code:p.code,photoId:p.photoId})})),orders:state.orders.map(o=>({id:o.id,ref:o.ref,date:o.date,party:o.party,city:o.city,submitter:o.submitter,code:o.code,color:o.color,pcs:o.pcs,pricingVersion:o.pricingVersion,discountV2:o.discountV2,remaining:o.remaining})),dispatch:(state.dispatchPlans||[]).filter(p=>p.status==="Dispatched"&&p.freightV2).map(p=>({id:p.id,date:p.actualDate||state.dispatch.find(d=>d.dispatchPlanId===p.id)?.date||p.freightV2?.transactionDate||p.dispatchedAt,confirmedAt:p.dispatchedAt,ref:p.ref,party:p.party,orderRef:p.orderRef,freightV2:p.freightV2}))});}
 catch{return response({error:"Discount settings unavailable."},503)}
}
export async function POST(req:Request){
 if(!sameOrigin(req))return response({error:"Invalid request origin."},403);
 if(!await isOwner(req))return response({error:"Admin access only."},403);
 try{
  const body=await req.json() as Record<string,unknown>;
  const [{state,revision},distributors]=await Promise.all([getState(),activeAccounts()]);
  const requested=String(body.action||""),candidate=body.scheme as SchemeInput|undefined;
  if(requested==="saveSchemeGroup"&&candidate&&!candidate.id&&typeof candidate.requestId==="string"){
   const replay=(state.discountV2?.groups||[]).find(g=>g.requestId===candidate.requestId);
   if(replay)return replay.requestFingerprint===schemeFingerprint(candidate)?response({revision,settings:discountConfig(state),scheme:replay,replayed:true}):response({error:"This request identifier belongs to a different saved scheme. Reload before retrying."},409);
  }
  if(body.revision!==revision)return response({error:"Discount settings changed. Reload and retry.",revision},409);
  const config=structuredClone(state.discountV2||emptyDiscountConfig()),ids=distributors.map(d=>d.id),action=requested,reason=String(body.reason||"").trim(),actor=ADMIN_USERNAME;let importResult:Record<string,number|boolean|DiscountScheme>={};
  if(action==="previewScheme"){
   const input=candidate||{},preview=previewScheme(input,state,config,ids,actor);
   if(preview.ineligible.length||input.status==="active"&&preview.conflicts.length)return response({...preview,capacity:{ok:false,reason:"Resolve ineligible items or active overlaps before saving."}});
   const simulated=structuredClone(config);saveScheme(input,state,simulated,ids,actor,"Preview only — not persisted");
   return response({...preview,capacity:schemeCapacity(state,simulated)});
  }
  if(action==="previewSchemeBatch"||action==="importSchemeBatch"){
   const rows=body.schemes;
   if(!Array.isArray(rows)||rows.length<1||rows.length>100)throw Error("Choose 1–100 grouped scheme rows per import.");
   let work=structuredClone(config),created=0,updated=0;
   const errors:{row:number;error:string}[]=[];
   for(let i=0;i<rows.length;i++){
    const entry=rows[i] as {operation?:string;scheme?:SchemeInput};
    try{
     if(!entry||!entry.scheme||!["create","update"].includes(String(entry.operation)))throw Error("Choose create or explicit update for each scheme.");
     if(entry.operation==="create"&&entry.scheme.id)throw Error("A new scheme cannot overwrite an existing scheme ID.");
     if(entry.operation==="update"&&(!entry.scheme.id||typeof entry.scheme.version!=="number"||!Number.isSafeInteger(entry.scheme.version)))throw Error("Update needs the current scheme ID and numeric version from an export.");
     const next=structuredClone(work);
     saveScheme(entry.scheme,state,next,ids,actor,reason||"Admin confirmed grouped scheme workbook");
     work=next;if(entry.operation==="create")created++;else updated++;
    }catch(e){errors.push({row:i+2,error:e instanceof Error?e.message:"Invalid grouped scheme."})}
   }
   if(!errors.length){const capacity=schemeCapacity(state,work);if(!capacity.ok)errors.push({row:1,error:capacity.reason})}
   if(action==="previewSchemeBatch")return response({created,updated,rejected:errors.length,errors});
   if(errors.length)throw Error(`Nothing imported. Row ${errors[0].row}: ${errors[0].error}`);
   config.groups=work.groups;config.rules=work.rules;config.audit=work.audit;config.version=work.version;importResult={created,updated};
  }else if(action==="saveSchemeGroup"||action==="setSchemeStatus"){
   const input=action==="setSchemeStatus"?(config.groups||[]).find(g=>g.id===body.id):candidate;
   if(!input)throw Error("Scheme changed. Reload before saving.");
   if(action==="setSchemeStatus"&&(!Number.isSafeInteger(body.version)||body.version!==input.version))throw Error("Scheme version changed. Reload before changing its status.");
   if(action==="setSchemeStatus"&&!(["active","inactive","archived"].includes(String(body.status))))throw Error("Choose a valid scheme status.");
   const group=saveScheme(action==="setSchemeStatus"?{...input,status:body.status as DiscountScheme["status"]}:input,state,config,ids,actor,reason);
   importResult={scheme:group};
  }else if(action==="validateImport"||action==="importRules"){
   if(!Array.isArray(body.rules)||body.rules.length<1||body.rules.length>500)throw Error("Choose 1–500 imported rules.");
   const errors:{row:number;error:string}[]=[];let accepted=0,updated=0,skipped=0;
   for(const [index,raw] of body.rules.entries()){
    try{const input=raw as Partial<DiscountRule>&{operation?:string};if(!input||typeof input!=="object"||Array.isArray(input))throw Error("Invalid import row.");
     if(input.operation&&input.operation!=="update")throw Error("Operation must be blank (create) or update.");
     const old=input.operation==="update"?config.rules.find(r=>r.id===input.id):undefined;
     if(input.operation==="update"&&(!old||Number(input.version)!==old.version))throw Error("Rule ID or version changed. Export and review the latest master before updating.");
     if(old?.schemeId)throw Error("This SKU belongs to a grouped scheme. Edit the parent scheme instead.");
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
   if(raw?.id&&config.rules.some(r=>r.id===raw.id&&r.schemeId))throw Error("Edit or duplicate the grouped scheme instead of a linked SKU rule.");
   if(raw?.id&&action!=="duplicateRule"&&!old)throw Error("Rule changed or no longer exists. Reload before saving.");
   const rule=validateRule(raw,{...state,discountV2:config},ids,actor,old);
   if(old)config.rules[config.rules.indexOf(old)]=rule;else config.rules.unshift(rule);
   recordAudit(config,actor,action,old||null,rule,reason);
  }else if(action==="setStatus"||action==="bulkStatus"){
   const target=body.status;if(!["active","inactive","archived"].includes(String(target)))throw Error("Invalid rule status.");
   const requested=action==="setStatus"?[body.id]:body.ids;
   if(!Array.isArray(requested)||!requested.length||requested.length>500||requested.some(id=>typeof id!=="string"))throw Error("Select valid rules.");
   const unique=[...new Set(requested as string[])];if(unique.some(id=>!config.rules.some(r=>r.id===id)))throw Error("Rule changed. Reload before saving.");
   if(unique.some(id=>config.rules.some(r=>r.id===id&&r.schemeId)))throw Error("Change grouped scheme status from the parent scheme.");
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
  if(["saveSchemeGroup","setSchemeStatus","importSchemeBatch"].includes(action)){const capacity=schemeCapacity(state,config);if(!capacity.ok)throw Error(capacity.reason)}
  if(!await saveState(state,revision))return response({error:"Discount settings changed. Reload and retry."},409);
  return response({revision:revision+1,settings:config,...importResult});
 }catch(e){return response({error:e instanceof Error?e.message:"Unable to update discount settings."},400)}
}