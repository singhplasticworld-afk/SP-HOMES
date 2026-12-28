export type InnerStandard={pcsPerInner:number,innersPerBdl:number,mix:Record<string,number>};
export type InnerPackingProduct={pack:number,colors:string[],innerStandard?:InnerStandard};
type Product=InnerPackingProduct;
export function validateInnerStandard(pack:number,colors:string[],raw:unknown):InnerStandard{
 if(!raw||typeof raw!=="object")throw Error("Enter inner packing standard.");
 const input=raw as InnerStandard,pcsPerInner=Number(input.pcsPerInner),innersPerBdl=Number(input.innersPerBdl);
 if(!Number.isSafeInteger(pcsPerInner)||pcsPerInner<1||!Number.isSafeInteger(innersPerBdl)||innersPerBdl<1||pcsPerInner*innersPerBdl!==pack)throw Error("PCS per Inner × Inners per BDL must equal standard PCS per BDL.");
 if(!input.mix||typeof input.mix!=="object"||Array.isArray(input.mix))throw Error("Enter colour breakup per inner.");
 const entries=Object.entries(input.mix).map(([c,v])=>[c,Number(v)] as const);
 if(entries.some(([c,v])=>!colors.includes(c)||c==="Mixed Color"||!Number.isSafeInteger(v)||v<0))throw Error("Use valid individual colours and whole PCS per inner.");
 const mix=Object.fromEntries(entries.filter(([,v])=>v>0));
 const counts=Object.values(mix);
 if(counts.length<2||counts.reduce((n,v)=>n+v,0)!==pcsPerInner)throw Error("Mixed inner requires at least two colours; total must equal PCS per Inner.");
 return {pcsPerInner,innersPerBdl,mix};
}
export function innerStandard(p:Product|undefined):InnerStandard|null{
 if(!p?.innerStandard)return null;
 try{return validateInnerStandard(p.pack,p.colors,p.innerStandard)}catch{return null}
}
export function fixedMix(std:InnerStandard,bdl:number){return Object.entries(std.mix).map(([color,pcs])=>({color,pcs:pcs*std.innersPerBdl*bdl}))}
export function fixedMixCapacity(std:InnerStandard,balances:Record<string,number>){return Math.min(...fixedMix(std,1).map(r=>Math.floor((balances[r.color]||0)/r.pcs)))}
export function batchInnerStandard(p:Product|undefined,mix:unknown):InnerStandard|null{
 const std=innerStandard(p);if(!std)return null;
 try{return validateInnerStandard(p!.pack,p!.colors,{...std,mix})}catch{return null}
}
export function canAdjustInner(std:InnerStandard,balances:Record<string,number>){
 const caps=Object.entries(balances).filter(([c])=>c!=="Mixed Color").map(([,v])=>Math.floor(v/std.innersPerBdl)).filter(v=>v>0);
 return caps.length>=2&&std.pcsPerInner>=2&&caps.reduce((a,b)=>a+b,0)>=std.pcsPerInner;
}

// The stored recipe remains PCS per master bundle for compatibility with existing plans.
// Operators edit PCS per liner if an inner standard exists, otherwise PCS per master.
export function mixPackingUnit(p:Product){
 const std=innerStandard(p),multiplier=std?.innersPerBdl||1;
 return {std,multiplier,capacity:std?.pcsPerInner||p.pack,label:std?"Liner":"BDL"};
}
export function masterMixFromUnit(p:Product,recipe:Record<string,number>){
 const {multiplier}=mixPackingUnit(p);
 return Object.fromEntries(Object.entries(recipe).map(([c,v])=>[c,v*multiplier]));
}
export function unitMixFromMaster(p:Product,recipe:Record<string,number>){
 const {multiplier}=mixPackingUnit(p);
 return Object.fromEntries(Object.entries(recipe).map(([c,v])=>[c,v/multiplier]));
}
