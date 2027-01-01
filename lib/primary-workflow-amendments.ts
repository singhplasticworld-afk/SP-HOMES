import type {Entry,State} from "./operations";
import {allocatePaise,salesOrderDocument,type CommercialDocument} from "./commercial-documents";
import {DISCOUNT_ENGINE_VERSION} from "./discount-v2";
import {orderRows,integer,type ManagedOrder} from "./primary-workflow-model";
import {blankManagedOrder,type BlankCommercial,requiresCommercialReview} from "./primary-workflow-blank-document";

function prorate(value:number,pcs:number,total:number){
 if(!integer(value)||!integer(pcs,1)||!integer(total,1))throw Error("Saved financial terms require an Admin review before amending quantity.");
 if(pcs<=total)return allocatePaise(value,0,pcs,total);
 // A repeat order may exceed the original quantity. Keep the saved per-unit terms;
 // use exact integer arithmetic so the intermediate product cannot lose a paise.
 const scaled=(BigInt(value)*BigInt(pcs)+BigInt(Math.floor(total/2)))/BigInt(total);
 if(scaled>BigInt(Number.MAX_SAFE_INTEGER))throw Error("Amended quantity exceeds supported financial precision.");
 return Number(scaled);
}
export function scaleSavedOrderLine(original:Entry,pcs:number):Entry{
 const total=original.pcs;if(!integer(pcs,1)||!integer(total,1)||!integer(original.basicPaise)||!integer(original.taxPaise)||!integer(original.grossPaise)||original.basicPaise+original.taxPaise!==original.grossPaise)throw Error("Original saved quantity or commercial terms need review; no amendment was applied.");
 const copy=structuredClone(original);copy.pcs=pcs;copy.remaining=pcs;
 if(original.pricingVersion===DISCOUNT_ENGINE_VERSION){const v=original.discountV2;if(!v||v.version!==DISCOUNT_ENGINE_VERSION)throw Error("Original discount scheme snapshot is missing; do not reprice the old item.");const next={...v,originalBasicPaise:prorate(v.originalBasicPaise,pcs,total),ddPaise:prorate(v.ddPaise,pcs,total),sidPaise:prorate(v.sidPaise,pcs,total),skuPaise:prorate(v.skuPaise,pcs,total),qdPaise:prorate(v.qdPaise,pcs,total)};next.beforeQdPaise=next.originalBasicPaise-next.ddPaise-next.sidPaise-next.skuPaise;next.afterQdPaise=next.beforeQdPaise-next.qdPaise;if(next.afterQdPaise<0)throw Error("Saved discount amounts need review.");copy.discountV2=next;copy.basicPaise=next.afterQdPaise;}
 else{const d=original.discount;if(d){const fields=["distributorDiscountPaise","itemDiscountPaise","deadStockDiscountPaise","quantityDiscountPaise","freightDiscountPaise","cashDiscountPaise"] as const;const next={...d,originalBasicPaise:prorate(d.originalBasicPaise??original.basicPaise,pcs,total)};for(const field of fields)next[field]=prorate(d[field]||0,pcs,total);copy.discount=next;copy.basicPaise=next.originalBasicPaise-fields.reduce((sum,field)=>sum+next[field],0);}else copy.basicPaise=prorate(original.basicPaise,pcs,total)}
 copy.taxPaise=prorate(original.taxPaise,pcs,total);copy.grossPaise=copy.basicPaise+copy.taxPaise;
 if(!integer(copy.basicPaise)||!integer(copy.taxPaise))throw Error("Derived saved financial terms need review.");
 return copy;
}
export function managedOrderDocument(s:State,key:string):CommercialDocument|BlankCommercial{
 const rows=orderRows(s,key).filter(l=>l.pcs>Number(l.amendedReductionPcs||0));
 if(!rows.length)throw Error("No remaining ordered quantities are available for this sales order.");
 const projection=rows.map(l=>l.amendedReductionPcs?scaleSavedOrderLine(l,l.pcs-l.amendedReductionPcs):l);
 if(projection.some(l=>requiresCommercialReview(l).length))return blankManagedOrder(s,projection);
 const copy={...s,orders:s.orders.map(l=>projection.find(p=>p.id===l.id)||l)};
 const document=salesOrderDocument(copy,key);document.so4=true;return document;
}
export function preserveOrderVersion(s:State,o:ManagedOrder,actor:string,reason:string){
 const document=managedOrderDocument(s,o.key);o.documents??=[];if(o.documents.some(v=>v.version===o.version))throw Error("This Sales Order version was already archived. Reload before amending.");
 o.documents.push({version:o.version,document,at:new Date().toISOString(),actor,reason});
 if(o.documents.length>100)throw Error("Archive earlier amendment documents before adding more revisions.");
}