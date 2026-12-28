"use client";
import type {RefObject} from "react";
import {Plus,Trash2} from "lucide-react";
import type {Entry} from "../lib/operations";
import {innerStandard,type InnerPackingProduct} from "../lib/inner-packing";
import {materialAllowed,materialSize,type Material,type MaterialLine} from "../lib/packing-materials";

const n=(value:number)=>value.toLocaleString("en-IN",{maximumFractionDigits:3});
type Props={
 product:Entry;materials:Material[];lines:MaterialLine[];busy:boolean;
 editorRef:RefObject<HTMLDivElement|null>;
 setLines:React.Dispatch<React.SetStateAction<MaterialLine[]>>;
 onCreateMaterial:()=>void;onSave:()=>void;
};

export default function ItemPackingEditor({product,materials,lines,busy,editorRef,setLines,onCreateMaterial,onSave}:Props){
 const std=innerStandard(product as InnerPackingProduct);
 const addLine=()=>materials.length
  ?setLines(old=>[...old,{stage:std?"inner":"master",materialCode:"",qty:1}])
  :onCreateMaterial();
 return <div ref={editorRef} tabIndex={-1} className="packing-item-editor" data-testid="packing-item-editor">
  <h3 data-testid="packing-item-editor-heading">Editing {product.code} packing standard</h3>
  <div className="hint" data-testid="packing-item-editor-context"><b>{product.code} · {product.name}</b><p>{product.pack} PCS/BDL · {std?`${std.pcsPerInner} PCS/Inner × ${std.innersPerBdl} Inner/BDL`:"No inner standard set; master packing only"}</p></div>
  {!materials.length&&<p className="warning" role="status" data-testid="packing-materials-empty">No packing materials exist yet. Tap Add Material to create one; this item will stay selected.</p>}
  <form onSubmit={e=>{e.preventDefault();onSave()}}>
   {lines.map((line,i)=>{
    const available=materials.filter(m=>materialAllowed(m.type,line.stage));
    return <div key={i} className="distLine" data-testid={`packing-material-line-${i}`}>
     <div className="panelHeading"><b>Material {i+1}</b><button type="button" className="iconButton" data-testid={`packing-line-remove-${i}`} aria-label={`Remove material ${i+1}`} onClick={()=>setLines(old=>old.filter((_,j)=>i!==j))}><Trash2 size={17}/></button></div>
     <div className="material-form-grid">
      <label>Stage<select data-testid={`packing-line-stage-${i}`} value={line.stage} onChange={e=>setLines(old=>old.map((x,j)=>j===i?{...x,stage:e.target.value as MaterialLine["stage"],materialCode:""}:x))}>{std&&<option value="inner">Inner packing</option>}<option value="master">Master packing</option></select></label>
      <label>Material<select data-testid={`packing-line-material-${i}`} required value={line.materialCode} onChange={e=>setLines(old=>old.map((x,j)=>j===i?{...x,materialCode:e.target.value}:x))}><option value="">Select material</option>{available.map(m=><option key={m.code} value={m.code}>{m.code} · {m.name} · {materialSize(m)}</option>)}</select></label>
      <label>Qty PCS per {line.stage==="inner"?"Inner":"BDL"}<input data-testid={`packing-line-qty-${i}`} type="number" min="1" max="10000" step="1" required value={line.qty||""} onChange={e=>setLines(old=>old.map((x,j)=>j===i?{...x,qty:Number(e.target.value)}:x))}/></label>
     </div>
     {!available.length&&<p className="warning" role="status" data-testid={`packing-line-no-materials-${i}`}>No materials fit this stage. <button type="button" className="smallButton" data-testid={`packing-add-compatible-${i}`} onClick={onCreateMaterial}>Create a material</button></p>}
     <p className="hint">Per BDL: {n(line.qty*(line.stage==="inner"?(std?.innersPerBdl||0):1))} material PCS</p>
    </div>;
   })}
   <div className="distActions"><button type="button" className="secondary" data-testid="packing-item-add-material" disabled={busy||lines.length>=50} onClick={addLine}><Plus size={17}/>Add Material</button><button className="primary" data-testid="packing-item-save-standard" disabled={busy||(!lines.length&&!product.materialLines?.length)}>Save Item Standard</button></div>
  </form>
 </div>;
}