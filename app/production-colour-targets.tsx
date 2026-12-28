"use client";
import type {Entry} from "../lib/operations";
import {innerStandard,fixedMix} from "../lib/inner-packing";
import styles from "./production-entry.module.css";

export default function ProductionColourTargets({product,draft,onChange,linked}:{product:Entry;draft:Entry;onChange:(draft:Entry)=>void;linked:boolean}){
 const patch=(key:string,value:unknown)=>onChange({...draft,[key]:value});
 const colors:string[]=product.colors.filter((c:string)=>c!=="Mixed Color"),std=innerStandard({pack:product.pack,colors:product.colors,innerStandard:product.innerStandard}),mixedBdl=Number(draft.mixedBdl)||0,hasMixed=mixedBdl>0,fixed=std?Object.fromEntries(fixedMix(std,1).map(r=>[r.color,r.pcs])):{},unavailable=[...new Set([...Object.keys(draft.singles||{}),...Object.keys(draft.mix||{})].filter(c=>!colors.includes(c)))];
 return <section className={styles.targets} data-testid="production-colour-targets"><h3>Colour-wise quantities</h3>
  {product.colors.includes("Mixed Color")&&<label>Mixed Color BDL<input data-testid="production-mixed-bdl" type="number" min="0" max="1000000" step="1" disabled={linked} value={draft.mixedBdl??0} onChange={e=>patch("mixedBdl",e.target.value)}/></label>}
  {hasMixed&&<p className="hint" data-testid="production-mixed-instructions">{std?`Fixed recipe: ${std.pcsPerInner} PCS per inner × ${std.innersPerBdl} inners = ${product.pack} PCS per BDL. The colour breakup is calculated automatically.`:`Enter the colour mix per BDL: at least two colours, totalling ${product.pack} PCS.`}</p>}
  {!!unavailable.length&&<p className="warning" data-testid="production-unavailable-colours">No longer applicable: {unavailable.join(", ")}. Clear these quantities before saving.<button data-testid="production-clear-unavailable" type="button" className="secondary" onClick={()=>onChange({...draft,singles:Object.fromEntries(Object.entries(draft.singles||{}).filter(([c])=>colors.includes(c))),mix:Object.fromEntries(Object.entries(draft.mix||{}).filter(([c])=>colors.includes(c)))})}>Clear unavailable colours</button></p>}
  <div className={styles.colours}>{colors.map(color=>{const single=Number(draft.singles?.[color])||0,mix=std?(fixed[color]||0):(Number(draft.mix?.[color])||0),target=single*product.pack+(hasMixed?mix*mixedBdl:0);return <div key={color} className={`${styles.colourRow} ${hasMixed?styles.withMix:""}`} data-testid={`production-colour-row-${color}`}>
   <b className={styles.colourName}>{color}</b><label>Single BDL<input data-testid={`production-qty-${color}`} aria-label={`${color} single BDL`} type="number" inputMode="numeric" min="0" max="1000000" step="1" placeholder="0" value={draft.singles?.[color]??""} onChange={e=>patch("singles",{...draft.singles,[color]:e.target.value})}/></label>
   {hasMixed&&(std?<div className={styles.quantity} data-testid={`production-mixed-pcs-${color}`}><span>Mixed PCS / BDL</span><strong>{mix}</strong><small>{std.mix[color]||0} PCS per inner</small></div>:<label>Mixed PCS / BDL<input data-testid={`production-mix-${color}`} aria-label={`${color} mixed PCS per BDL`} type="number" inputMode="numeric" min="0" max={product.pack} step="1" placeholder="0" value={draft.mix?.[color]??""} onChange={e=>patch("mix",{...draft.mix,[color]:e.target.value})}/></label>)}
   <div className={styles.quantity} data-testid={`production-pcs-${color}`}><span>Target</span><strong>{target.toLocaleString("en-IN")} PCS</strong></div>
  </div>;})}</div>
 </section>;
}