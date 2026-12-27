"use client";
import {useEffect,useState,type ReactNode} from "react";
import {Package,Plus,Trash2} from "lucide-react";
import {blankOrderGroup,type DraftGroup,type DraftProduct} from "../lib/order-draft";
import {colourHex,colourSwatch,recolourPixels} from "../lib/colour-preview";
import {catalogueVariantPhoto} from "../lib/catalogue-colours";
import {money,priceLine,rateText} from "../lib/pricing";
const n=(v:number)=>v.toLocaleString("en-IN");
export function ColourPhoto({product,colour}:{product:DraftProduct;colour:string}){
 const [result,setResult]=useState<{key:string;url:string}|null>(null);
 const hex=colourHex(colour),key=product.photo+"|"+colour,actual=catalogueVariantPhoto(product.code,colour);
 useEffect(()=>{
  if(actual||!product.photo||!hex)return;
  let cancelled=false;
  const img=new Image();
  img.onload=()=>{if(cancelled)return;try{
   const canvas=document.createElement("canvas"),scale=Math.min(1,640/Math.max(img.naturalWidth,img.naturalHeight));
   canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
   const ctx=canvas.getContext("2d");if(!ctx)return;
   ctx.drawImage(img,0,0,canvas.width,canvas.height);
   const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
   recolourPixels(pixels.data,hex);
   ctx.putImageData(pixels,0,0);if(!cancelled)setResult({key,url:canvas.toDataURL("image/jpeg",.92)});
  }catch{/* Original catalogue photo remains available. */}};
  img.src=product.photo;
  return()=>{cancelled=true;img.onload=null;};
 },[product.photo,hex,key,actual]);
 const simulated=!actual&&!!hex&&result?.key===key;
 const preview=actual||(simulated?result.url:product.photo);
 return <div className="orderPhoto colourOrderPhoto">
 {preview?<img src={preview} alt={product.name+(actual?" in "+colour:simulated?" in approximate "+colour:" catalogue photo")}/>:<div className="orderPhotoPlaceholder"><Package size={36}/></div>}
 <div><b>{product.name}</b><small>{product.code} · {product.pack} PCS/BDL</small>
 {colour&&<div className="orderPreviewColour"><i style={{background:colourSwatch(colour)}}/>{colour}</div>}
 <small>{actual?"Catalogue photo · closest colour":simulated?"Colour preview — actual shade may vary":colour?/mixed/i.test(colour)?"Mixed colour · original catalogue photo":hex&&product.photo?"Loading preview / original photo":"Selected colour · actual variant photo unavailable":product.photoNote||"Select a colour to preview"}</small>
 </div></div>
}
export function ItemGroup<G extends DraftGroup>({group,products,chosen,onChange,onRemove,canRemove,stock,requiredProduct=true,lockProduct=false,disabled=false,unit="BDL",testPrefix="order-entry",extra,showValue=true,rate,rateLabel="Dealer"}:{group:G;products:DraftProduct[];chosen:Set<string>;onChange:(g:G)=>void;onRemove:()=>void;canRemove:boolean;stock?:(code:string,colour:string)=>number;requiredProduct?:boolean;lockProduct?:boolean;disabled?:boolean;unit?:"BDL"|"PCS";testPrefix?:string;extra?:ReactNode;showValue?:boolean;rate?:number;rateLabel?:string}){
 const [active,setActive]=useState("");
 const p=products.find(p=>p.code===group.code);
 const colour=p?.colors.includes(active)?active:"";
 const entries=p?.colors.map(c=>({c,q:Number(group.quantities[c]||0)})).filter(x=>Number.isSafeInteger(x.q)&&x.q>0&&x.q<=100000)||[];
 const qty=entries.reduce((s,x)=>s+x.q,0),pcs=qty*(unit==="BDL"?(p?.pack||0):1),price=rate??p?.dealerRate;
 let gross:number|null=null;try{if(price&&Number.isFinite(price)&&price>0)gross=priceLine(price,pcs).grossPaise;}catch{/* Invalid drafts remain editable; commit validation handles the error. */}
 return <div className="distLine colourOrderGroup" id={"order-item-"+group.id}>
 <div className="distLineHead"><b data-testid={`${testPrefix}-current-product`}><Package size={17}/>{p? p.code+" · "+p.name:"Select item"}</b><button type="button" className="iconButton" data-testid={`${testPrefix}-clear-product`} aria-label="Remove product" disabled={disabled||!canRemove} onClick={onRemove}><Trash2 size={17}/></button></div>
 <label>Product / Item code<select data-testid={`${testPrefix}-sku`} required={requiredProduct} disabled={disabled||lockProduct} value={group.code} onChange={e=>{setActive("");onChange({...group,code:e.target.value,quantities:{}})}}><option value="">Select product code</option>{products.map(p=><option key={p.code} value={p.code} disabled={p.code!==group.code&&chosen.has(p.code)}>{p.code} — {p.name}</option>)}</select></label>
 {p&&<><ColourPhoto product={p} colour={colour}/>{extra}<div className={"colourOrderHeading"+(unit==="PCS"?" pcsOnly":"")}><span>Colour</span><span>Quantity ({unit})</span>{unit==="BDL"&&<span>PCS</span>}</div>
 <div className="colourOrderRows">{p.colors.map((c,i)=>{const raw=group.quantities[c]??"",q=Number(raw)||0;return <div className={"colourOrderRow"+(unit==="PCS"?" pcsOnly":"")+(c===colour?" active":"")} key={c}><button type="button" className="colourOrderLabel" data-testid={`${testPrefix}-colour-${i}`} disabled={disabled} aria-pressed={c===colour} onClick={()=>setActive(c)}><i style={{background:colourSwatch(c)}}/><span><b>{c}</b>{stock&&<small>Stock: {n(Math.floor(stock(p.code,c)/p.pack))} BDL + {n(stock(p.code,c)%p.pack)} PCS</small>}</span></button><input data-testid={`${testPrefix}-quantity-${i}`} aria-label={p.code+" "+c+" quantity "+unit} disabled={disabled} type="number" inputMode="numeric" min="0" max="100000" step="1" placeholder="0" value={raw} onFocus={()=>setActive(c)} onChange={e=>{setActive(c);onChange({...group,quantities:{...group.quantities,[c]:e.target.value}})}}/>{unit==="BDL"&&<span className="colourOrderPCS" data-testid={`${testPrefix}-pcs-${i}`}>{n(q*p.pack)}</span>}</div>})}</div>
 <div className="distCalc" data-testid={`${testPrefix}-current-total`}><span><b>{n(qty)} {unit}{unit==="BDL"?` · ${n(pcs)} PCS`:""}</b></span>{showValue&&(gross!==null&&price?<span>{rateLabel} {rateText(price)}/PCS · <b>{money(gross)}</b> incl. GST</span>:<span className="redText">Check rate and quantity</span>)}</div></>}
 </div>
}
export default function OrderItems({groups,products,onChange,stock}:{groups:DraftGroup[];products:DraftProduct[];onChange:(groups:DraftGroup[])=>void;stock?:(code:string,colour:string)=>number}){
 const chosen=new Set(groups.map(g=>g.code).filter(Boolean));
 return <div className="colourOrderEditor"><div className="panelHeading"><div><h2>Order Items</h2><p>Select each product once. Enter BDL for every required colour (blank or 0 = not ordered). Tap colour to preview.</p></div></div>
 {groups.map((group,i)=><ItemGroup key={group.id} group={group} products={products} chosen={chosen} onChange={g=>onChange(groups.map((x,j)=>j===i?g:x))} canRemove={groups.length>1} onRemove={()=>onChange(groups.filter((_,j)=>j!==i))} stock={stock}/>)}
 <button type="button" className="secondary wide" disabled={groups.length>=100||groups.some(g=>!g.code)||chosen.size>=products.length} onClick={()=>onChange([...groups,blankOrderGroup()])}><Plus size={17}/> Add another item</button></div>
}
