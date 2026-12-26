import type {Entry} from "../lib/operations";
import {mixPackingUnit,unitMixFromMaster} from "../lib/inner-packing";
import {validRecipe,type Recipe} from "../lib/packing-planner";
const n=(v:number)=>v.toLocaleString("en-IN");
export function MixBreakup({product,mix,bdl,singleBdl=0,existingMixedBdl=0}:{product:Entry,mix:Recipe,bdl:number,singleBdl?:number,existingMixedBdl?:number}){
 const {std,multiplier,capacity}=mixPackingUnit(product as any);
 const perUnit=unitMixFromMaster(product as any,mix);
 const valid=validRecipe(product.pack,product.colors,mix)&&Object.values(perUnit).every(v=>Number.isSafeInteger(v)&&v>=0);
 if(!valid)return null;
 return <div className="hint"><b>{std?"Inner liner → Master BDL":"Direct Master Mix"} · Automatic calculation</b>
 {std&&<p>{capacity} PCS/Liner × {multiplier} Liners/BDL = {product.pack} PCS/BDL</p>}
 <div className="tablewrap"><table><thead><tr><th>Colour</th>{std&&<th>PCS / Liner</th>}<th>PCS / BDL</th><th>Required PCS ({n(bdl)} BDL)</th></tr></thead><tbody>{Object.entries(mix).filter(([,v])=>v>0).map(([c,v])=><tr key={c}><td>{c}</td>{std&&<td>{n(perUnit[c])}</td>}<td>{n(v)}</td><td><b>{n(v*bdl)}</b></td></tr>)}<tr><td><b>Total</b></td>{std&&<td>{n(capacity)}</td>}<td>{n(product.pack)}</td><td><b>{n(bdl*product.pack)}</b></td></tr></tbody></table></div>
 {std&&<p>Mixed liners: <b>{n(bdl*multiplier)}</b> · Single-colour liners: <b>{n(singleBdl*multiplier)}</b> · {existingMixedBdl>0&&<>Already mixed liners: <b>{n(existingMixedBdl*multiplier)}</b> · </>}Total liners: <b>{n((bdl+singleBdl+existingMixedBdl)*multiplier)}</b></p>}</div>;
}
