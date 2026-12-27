import type {Entry} from "./operations";
export function orderKey(x:Entry):string {
 if(x.orderId)return "order:"+x.orderId;
 if(x.requestId)return "request:"+JSON.stringify([x.submitter||"",x.requestId]);
 return "legacy:"+JSON.stringify([x.ref,x.party,x.date]);
}
export function groupOrders(orders:Entry[],stock:Entry[]){
 const groups=new Map<string,Entry[]>();
 for(const o of orders){const key=orderKey(o);const items=groups.get(key)||[];items.push(o);groups.set(key,items)}
 return [...groups].map(([key,items])=>{
  const first=items[0],totalPcs=items.reduce((a,x)=>a+x.pcs,0),pendingPcs=items.reduce((a,x)=>a+x.remaining,0);
  const orderedBdl=items.reduce((a,x)=>a+Math.floor(x.pcs/x.packedAt),0),orderedLoose=items.reduce((a,x)=>a+x.pcs%x.packedAt,0);
  const pendingBdl=items.reduce((a,x)=>a+Math.floor(x.remaining/x.packedAt),0),pendingLoose=items.reduce((a,x)=>a+x.remaining%x.packedAt,0);
  const demand=new Map<string,number>(),onHand=new Map<string,number>();
  for(const x of items){const k=JSON.stringify([x.code,x.color]);demand.set(k,(demand.get(k)||0)+x.remaining)}
  for(const x of stock){const k=JSON.stringify([x.code,x.color]);onHand.set(k,(onHand.get(k)||0)+x.pcs)}
  const short=[...demand].some(([k,q])=>q>(onHand.get(k)||0));
  const priced=items.every(x=>[x.basicPaise,x.taxPaise,x.grossPaise].every(Number.isSafeInteger));
  return {key,ref:first.ref,party:first.party,date:first.date,contact:first.contact,city:first.city,address:first.address,gstin:first.gstin,remarks:first.remarks,source:first.source,items,totalPcs,pendingPcs,orderedBdl,orderedLoose,pendingBdl,pendingLoose,short,priced,
   basicPaise:items.reduce((a,x)=>a+(x.basicPaise||0),0),taxPaise:items.reduce((a,x)=>a+(x.taxPaise||0),0),grossPaise:items.reduce((a,x)=>a+(x.grossPaise||0),0),
   status:pendingPcs===0?"Completed":pendingPcs<totalPcs?"Part dispatched":"Pending"};
 });
}
export type OrderGroup=ReturnType<typeof groupOrders>[number];
