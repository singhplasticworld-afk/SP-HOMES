import type {State} from "./operations";
import {orderKey} from "./order-groups";
import {workflow,event,now} from "./primary-workflow-model";
export function packingProposal(s:State,packingLogId:string){const log=s.logs.find(x=>x.id===packingLogId&&x.type==="Packing");if(!log||!log.pcs||!log.rack)return;
 const eligible=s.orders.filter(o=>o.workflowVersion===1&&o.code===log.code&&o.color===log.color&&o.packedAt===s.products.find(p=>p.code===log.code)?.pack&&o.remaining>0&&s.primaryWorkflow?.orders[orderKey(o)]?.status==="Approved");
 if(!eligible.length)return;const w=workflow(s);w.allocationProposals??=[];if(w.allocationProposals.some(p=>p.packingLogId===packingLogId))return;
 let available=log.pcs;const candidates=eligible.sort((a,b)=>w.orders[orderKey(a)].createdAt.localeCompare(w.orders[orderKey(b)].createdAt)).map(o=>{const reserved=w.reservations.filter(r=>r.orderLineId===o.id).reduce((n,r)=>n+r.pcs,0),pending=Math.max(0,o.remaining-reserved),suggested=Math.min(pending,available);available-=suggested;return {orderLineId:o.id,orderRef:o.ref,pendingPcs:pending,reservedPcs:reserved,suggestedPcs:suggested}});
 const proposal={id:crypto.randomUUID(),packingLogId,code:log.code,color:log.color,rack:log.rack,pack:s.products.find(p=>p.code===log.code)!.pack,pcs:log.pcs,status:"Review" as const,candidates,createdAt:now()};w.allocationProposals.push(proposal);
 event(w,"Packing","Packing","Packing allocation review",[...new Set(eligible.map(o=>orderKey(o)))],undefined,undefined,`${log.pcs} PCS packed; Admin must explicitly allocate or leave stock free.`);return proposal;
}