import type {State} from "./operations";
import type {CountRow,StockTake} from "./stock-taking";
export const SKU_STOCK_AREA="__FINISHED_ALL_RACKS__";
export type CountDraft={bdl:string;loosePcs:string};

export function skuClosingRows(state:State,code:string):CountRow[]{
 const product=state.products.find(p=>p.code===code);if(!product)return [];
 if(!Number.isSafeInteger(product.pack)||product.pack<=0)throw Error("This SKU needs a valid PCS per BDL before stock taking.");
 const stock=state.stock.filter(r=>r.code===code);
 const colors=[...new Set<string>([...product.colors,...stock.filter(r=>r.pcs!==0).map(r=>r.color)])];
 return colors.map(color=>{
  const pcs=stock.filter(r=>r.color===color).reduce((sum,r)=>sum+Number(r.pcs||0),0);
  if(!Number.isSafeInteger(pcs)||pcs<0||pcs>1e9)throw Error("Review invalid system stock for "+color+" before counting.");
  return {id:JSON.stringify([code,color,SKU_STOCK_AREA]),code,name:product.name,color,location:SKU_STOCK_AREA,pack:product.pack,snapshotPcs:pcs,systemAtCount:pcs};
 });
}
export function countInput(bdl:unknown,loosePcs:unknown,pack:number):{pcs:number|null;error?:string}{
 const blank=(v:unknown)=>v===undefined||v===null||String(v).trim()==="";
 if(blank(bdl)&&blank(loosePcs))return {pcs:null};
 if(blank(bdl)||blank(loosePcs))return {pcs:null,error:"Enter both BDL and loose PCS; use 0 where none."};
 const valid=(v:unknown)=>(typeof v==="string"||typeof v==="number")&&/^\d+$/.test(String(v).trim())&&Number.isSafeInteger(Number(v))&&Number(v)<=100000000;
 if(!valid(bdl)||!valid(loosePcs))return {pcs:null,error:"Use non-negative whole numbers for BDL and loose PCS."};
 const pcs=Number(bdl)*pack+Number(loosePcs);
 if(!Number.isSafeInteger(pack)||pack<=0||!Number.isSafeInteger(pcs)||pcs>1e9)return {pcs:null,error:"Physical quantity is too large."};
 return {pcs};
}
export const rowDraft=(r:CountRow):CountDraft=>({bdl:r.bdl===undefined?"":String(r.bdl),loosePcs:r.loosePcs===undefined?"":String(r.loosePcs)});
export function colourComparison(r:CountRow,draft:CountDraft=rowDraft(r)){
 const input=countInput(draft.bdl,draft.loosePcs,r.pack);
 return {...input,variance:input.pcs===null?null:input.pcs-r.snapshotPcs};
}
export function exportSkuCount(take:StockTake){
 const rows:unknown[][]=[["SKU",take.code||take.rows[0]?.code],["Physical count date",take.date],["System snapshot captured",take.createdAt],["Scope","Finished stock across all racks; excludes unpacked production"],["Status",take.status],["Colour","Closing BDL","Closing loose PCS","Closing total PCS","Physical BDL","Physical loose PCS","Physical total PCS","Variance PCS","Result","Counted by"]];
 for(const row of take.rows){const c=colourComparison(row);rows.push([row.color,Math.floor(row.snapshotPcs/row.pack),row.snapshotPcs%row.pack,row.snapshotPcs,row.bdl,row.loosePcs,c.pcs,c.variance,c.variance===null?"Not counted":c.variance<0?"Shortage":c.variance>0?"Excess":"Matched",row.countedBy]);}
 return rows.map(row=>row.map(value=>'"'+(typeof value==="string"?value.replace(/^([=+@-])/ ,"'$1"):String(value??"")).replace(/"/g,'""')+'"').join(",")).join("\r\n");
}