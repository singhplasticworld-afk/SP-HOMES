import {apply,type Entry} from "../../../lib/operations";
import {priceNewPrimaryOrder} from "../../../lib/new-primary-pricing";
import {primaryDiscountGate} from "../../../lib/discount-v2-pricing";
import {engineActive,indiaDate} from "../../../lib/discount-v2";
import {response,getState,saveState,isOwner} from "../../../lib/state-server";
import {getStaff} from "../../../lib/staff-auth";
import {allowedStaffAction,departmentState} from "../../../lib/staff-permissions";
import {sameOrigin,activeAccount} from "../../../lib/distributor-auth";
import {requireProductPhoto} from "../../../lib/product-photo-server";
import {requireMouldRepairPhotos} from "../../../lib/mould-repair-photo-server";
import {linkedCompany} from "../../../lib/primary-workflow-server";
import {registerOrder} from "../../../lib/primary-workflow-model";
import {packingProposal} from "../../../lib/primary-workflow-packing";
const staffPortal=(req:Request)=>req.headers.get("x-sp-portal")==="staff";
async function actor(req:Request){if(!staffPortal(req)&&(await isOwner(req)))return {owner:true as const};const staff=await getStaff(req);return staff?{owner:false as const,staff}:null}
export async function GET(req:Request){try{const a=await actor(req);if(!a)return response({error:"Factory login required."},403);const {state,revision}=await getState();return response({revision,state:a.owner?state:departmentState(state,a.staff.role)})}catch{return response({error:"Database unavailable. Try again."},503)}}
export async function POST(req:Request){
 if(!sameOrigin(req))return response({error:"Invalid request origin."},403);
 try{
 const a=await actor(req);if(!a)return response({error:"Factory login required."},403);
 const action=await req.json() as Entry;
 if(!a.owner&&!allowedStaffAction(a.staff.role,action))return response({error:"This action is restricted to authorized departments / Admin."},403);
 const {revision,state}=await getState(),view=(s:typeof state)=>a.owner?s:departmentState(s,a.staff.role);
 if(action.revision!==revision)return response({error:"Data changed on another device. Refresh and retry.",revision,state:view(state)},409);
 if(action.type==="product"&&Object.hasOwn(action,"photoId")&&action.photoId!==null)await requireProductPhoto(action.photoId);
 if(action.type==="mouldRepairStart")await requireMouldRepairPhotos(state,action.mouldId,action.photoIds);
 const previousIds=new Set(state.logs.map(l=>l.id));
 const submitted={...action,erpActor:{name:a.owner?"Admin":a.staff.username,role:a.owner?"Admin":a.staff.role},...(!a.owner?{enteredBy:a.staff.username}:{}),...(action.type==="production"?{processCaptureRequired:true}:{})};
 const orderAction=action.type==="order"||action.type==="orderBatch";
 const selected=orderAction&&action.distributorId?await activeAccount(String(action.distributorId)):null;
 if(orderAction&&action.distributorId&&!selected)return response({error:"Distributor is no longer active. Select an active distributor."},400);
 if(orderAction&&!selected&&engineActive(state))return response({error:"Choose a mapped distributor before booking an order with active Primary discounts."},400);
 const previousOrders=orderAction?new Set(state.orders.map(x=>x.id)):null;
 // Always allocate on the server, including requests from older app versions.
 const normalized={...submitted,...(orderAction?{ref:undefined}:{}),...(selected?{party:selected.firm,contact:selected.contact,city:selected.city,address:selected.address,gstin:selected.gstin}:{})};
 const next=apply(state,normalized);
 if(orderAction&&previousOrders){const created=next.orders.filter(o=>!previousOrders.has(o.id));if(selected)for(const o of created)o.submitter="distributor:"+selected.id;priceNewPrimaryOrder(next,created,action,selected?.id||"");if(selected){const gate=primaryDiscountGate(next,created.map(l=>({code:l.code,color:l.color,pcs:l.pcs,pack:l.packedAt,rate:l.rate})),selected.id,indiaDate());if(gate.blocked)return response({error:gate.reason,code:"DISCOUNT_NOT_ACTIVE"},409);registerOrder(next,created,{distributorId:selected.id,company:await linkedCompany(selected.id),source:"Admin",creator:a.owner?"Admin":a.staff.username,priority:typeof action.priority==="string"?action.priority.slice(0,40):"Normal",committedDate:typeof action.committedDate==="string"?action.committedDate.slice(0,10):""});}}
 if(action.type==="packing")packingProposal(next,next.logs[0]?.id||"");
 if(!a.owner)for(const l of next.logs)if(!previousIds.has(l.id)){l.enteredBy=a.staff.username;l.department=a.staff.role;}
 if(!await saveState(next,revision))return response({error:"Data changed on another device. Refresh and retry."},409);
 return response({revision:revision+1,state:view(next),...(orderAction?{orderRef:next.orders[0].ref}:{})});
 }catch(e){return response({error:e instanceof Error?e.message:"Unable to save"},400)}
}
