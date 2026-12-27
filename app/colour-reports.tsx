"use client";
import {useState} from "react";
import {colourSwatch} from "../lib/colour-preview";
import {dispatchProductGroups,groupBy,quantityParts} from "../lib/colour-reports";
import {colorMinimum} from "../lib/stock-minimums";
import type {Entry} from "../lib/operations";
import {ColourPhoto} from "./order-items";
import type {DraftProduct} from "../lib/order-draft";
const n=(v:number)=>v.toLocaleString("en-IN");
function Swatch({colour}:{colour:string}){return <span className="reportColour"><i style={{background:colourSwatch(colour)}}/>{colour}</span>}
type Parts=ReturnType<typeof quantityParts>;
function Totals({parts}:{parts:Parts}){return <span>{n(parts.bdl)} BDL + {n(parts.loose)} PCS <small>({n(parts.pcs)} PCS)</small></span>}
export function FinishedColourReport({products,rows,allStock,skuMode,match,rackFilter,colorFilter}:{products:Entry[];rows:Entry[];allStock:Entry[];skuMode:boolean;match:(row:Entry)=>boolean;rackFilter:string;colorFilter:string}){
 const filtered=rows.filter(r=>r.pcs>0&&match(r)&&(rackFilter==="All"||r.rack===rackFilter)&&(colorFilter==="All"||r.color===colorFilter));
 const groups=products.map(p=>{
  const colors=[...new Set<string>([...p.colors,...filtered.filter(r=>r.code===p.code).map(r=>r.color)])].filter((c:string)=>(colorFilter==="All"||c===colorFilter)&&(skuMode?match({code:p.code,color:c})||filtered.some(r=>r.code===p.code&&r.color===c):filtered.some(r=>r.code===p.code&&r.color===c)));
  return {p,colors};
 }).filter(g=>g.colors.length);
 if(!groups.length)return <p className="empty">No matching stock records.</p>;
 return <div className="colourReport"><div className="hint">{groups.length} products · BDL and loose PCS calculated separately for each rack.</div>
 {groups.map(({p,colors})=>{const productRows=filtered.filter(r=>r.code===p.code&&colors.includes(r.color));const total=quantityParts(productRows,p.pack);return <section className="colourReportGroup" key={p.code}><header><div><b>{p.code} · {p.name}</b><small>{p.pack} PCS/BDL</small></div><Totals parts={total}/></header>
 <div className="tablewrap"><table><thead><tr><th>Colour</th><th>Full BDL</th><th>Loose PCS</th><th>Total PCS</th><th>Rack / Area</th>{skuMode&&<><th>Minimum (all racks)</th><th>Shortage (all racks)</th></>}</tr></thead><tbody>
 {colors.map((c:string)=>{const colorRows=productRows.filter(r=>r.color===c),parts=quantityParts(colorRows,p.pack),minimum=colorMinimum(p,c),all=allStock.filter(r=>r.code===p.code&&r.color===c).reduce((v,r)=>v+r.pcs,0);return <tr key={c}><td><Swatch colour={c}/>{!p.colors.includes(c)&&<small>Existing stock only</small>}</td><td>{n(parts.bdl)}</td><td>{n(parts.loose)}</td><td><b>{n(parts.pcs)}</b></td><td>{colorRows.length?colorRows.map((r,i)=><div key={i} className="reportRack"><b>{r.rack}</b> · {n(Math.floor(r.pcs/p.pack))} BDL + {n(r.pcs%p.pack)} PCS</div>):"—"}</td>{skuMode&&<><td>{n(Math.ceil(minimum/p.pack))} BDL ({n(minimum)} PCS)</td><td>{Math.max(0,minimum-all)?<b className="redText">{n(Math.max(0,minimum-all))} PCS</b>:"—"}</td></>}</tr>})}
 </tbody></table></div></section>})}</div>
}
export function DispatchColourReport({rows,products}:{rows:Entry[];products:Entry[]}){
 const groups=dispatchProductGroups(rows);
 if(!groups.length)return <p className="empty">No matching dispatch records.</p>;
 return <div className="colourReport">{groups.map((group,i)=>{const first=group[0],p=products.find(p=>p.code===first.code),total=quantityParts(group,first.pack),byColour=groupBy(group,r=>r.color);return <section className="colourReportGroup" key={first.id||i}><header><div><b>{first.code} · {p?.name||first.code}</b><small>{first.date} · {first.ref} · {first.party} · {first.pack} PCS/BDL</small>{(first.deliveryNote||first.invoice||first.vehicle)&&<small>{(first.deliveryNote||first.invoice)?"Delivery note / Ref: "+(first.deliveryNote||first.invoice):""} {first.vehicle?"Vehicle: "+first.vehicle:""}</small>}</div><Totals parts={total}/></header><div className="tablewrap"><table><thead><tr><th>Colour</th><th>Full BDL</th><th>Loose PCS</th><th>Total PCS</th><th>Rack / Area</th></tr></thead><tbody>{byColour.map((colorRows,i)=>{const q=quantityParts(colorRows,first.pack);return <tr key={i}><td><Swatch colour={colorRows[0].color}/></td><td>{n(q.bdl)}</td><td>{n(q.loose)}</td><td><b>{n(q.pcs)}</b></td><td>{colorRows.map((r,j)=><div className="reportRack" key={r.id||j}><b>{r.rack}</b> · {n(Math.floor(r.pcs/first.pack))} BDL + {n(r.pcs%first.pack)} PCS</div>)}</td></tr>})}</tbody></table></div></section>})}</div>
}
function DispatchGroup({rows,product,racks,stock,update}:{rows:{line:Entry;order:Entry;index:number}[];product:DraftProduct;racks:string[];stock:(code:string,color:string,rack?:string)=>number;update:(index:number,key:string,value:string)=>void}){
 const [colour,setColour]=useState("");
 return <div className="distLine colourOrderGroup"><b>{product.code} · {product.name}</b><ColourPhoto product={product} colour={colour}/><div className="dispatchColourRows">{rows.map(({line,order,index})=><div className="dispatchColourRow" key={line.order}><div><button type="button" className="colourOrderLabel" onClick={()=>setColour(order.color)}><Swatch colour={order.color}/></button><small>Pending: {n(Math.floor(order.remaining/order.packedAt))} BDL + {n(order.remaining%order.packedAt)} PCS · Stock: {n(stock(order.code,order.color))} PCS</small></div><div className="dispatchColourInputs"><label>Rack<select required={Number(line.qty)>0} value={line.rack} onFocus={()=>setColour(order.color)} onChange={e=>update(index,"rack",e.target.value)}><option value="">Choose rack</option>{racks.map(r=><option key={r}>{r}</option>)}</select></label><label>Qty<input required type="number" min="0" step="1" inputMode="numeric" value={line.qty} onFocus={()=>setColour(order.color)} onChange={e=>update(index,"qty",e.target.value)}/></label><label>Unit<select value={line.unit} onChange={e=>update(index,"unit",e.target.value)}><option>BDL</option><option>PCS</option></select></label></div>{line.rack&&<small>Rack availability: {n(stock(order.code,order.color,line.rack))} PCS</small>}</div>)}</div></div>
}
export function DispatchColourEntry({lines,items,products,racks,stock,update}:{lines:Entry[];items:Entry[];products:DraftProduct[];racks:string[];stock:(code:string,color:string,rack?:string)=>number;update:(index:number,key:string,value:string)=>void}){
 const rows=lines.flatMap((line,index)=>{const order=items.find(o=>o.id===line.order);return order?[{line,order,index}]:[];});
 return <div className="colourOrderEditor">{groupBy(rows,r=>r.order.code).map(group=>{const p=products.find(p=>p.code===group[0].order.code);return p?<DispatchGroup key={p.code} rows={group} product={p} racks={racks} stock={stock} update={update}/>:null;})}</div>
}
