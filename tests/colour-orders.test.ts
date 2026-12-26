import assert from "node:assert/strict";
import {orderDraft} from "../lib/order-draft";
import {colourHex,colourSwatch,recolourPixels} from "../lib/colour-preview";
import {catalogueHexes,catalogueShades,catalogueVariantPhoto,CATALOGUE_ORANGE,CATALOGUE_FIROZA_GREEN,CATALOGUE_ICE_GREEN,CATALOGUE_BABY_BLUE,CATALOGUE_DARK_BLUE} from "../lib/catalogue-colours";
import {existsSync} from "node:fs";
import {quantityParts,dispatchProductGroups} from "../lib/colour-reports";
import {apply,initial,normalize} from "../lib/operations";
const state=normalize(initial());
const product=state.products.find(p=>p.code==="G513")!;
const groups=[{id:"1",code:product.code,quantities:{Blue:"5",Orange:"3",Green:"2",Pink:"0",Black:""}}];
const draft=orderDraft(groups,[product as any]);
assert.equal(draft.error,"");
assert.deepEqual(draft.lines.map(l=>[l.color,l.qty]),[["Blue","5"],["Orange","3"],["Green","2"]]);
apply(state,{type:"orderBatch",date:"2026-12-23",party:"Test only",lines:draft.lines});
assert.equal(state.orders.length,3);
assert.equal(new Set(state.orders.map(o=>o.orderId)).size,1);
assert.equal(state.orders.reduce((v,o)=>v+o.pcs,0),10*product.pack);
assert.ok(orderDraft([{...groups[0],quantities:{Blue:"1.5"}}],[product as any]).error);
assert.ok(orderDraft([groups[0],{...groups[0],id:"2"}],[product as any]).error);
assert.ok(orderDraft([{...groups[0],quantities:{Invalid:"3"}}],[product as any]).error);
assert.ok(orderDraft([{...groups[0],quantities:{Blue:"0"}}],[product as any]).error);
assert.deepEqual(quantityParts([{pcs:23},{pcs:37}],20),{bdl:2,loose:20,pcs:60});
assert.equal(dispatchProductGroups([{code:"G513",date:"2026-12-23",ref:"SO",party:"P",pack:20,dispatchId:"1",color:"Blue"},{code:"G513",date:"2026-12-23",ref:"SO",party:"P",pack:20,dispatchId:"1",color:"Orange"},{code:"G513",date:"2026-12-23",ref:"SO",party:"P",pack:20,dispatchId:"2",color:"Green"}]).length,2);
const pixels=new Uint8ClampedArray([255,255,255,255,224,68,118,255,5,5,5,255]);
recolourPixels(pixels,colourHex("Blue")!);
assert.deepEqual([...pixels.slice(0,4)],[255,255,255,255]);
assert.ok(pixels[6]>pixels[4]);
assert.deepEqual([...pixels.slice(8)],[5,5,5,255]);
assert.equal(colourHex("Mixed Color"),undefined);
console.log("Multi-colour order, grouped dispatch, stock conversions and colour preview checks passed.");

// Catalogue shade references must remain distinct and must not relabel stock.
assert.equal(colourHex("Orange"),CATALOGUE_ORANGE);
assert.equal(colourHex("Firoza Green"),CATALOGUE_FIROZA_GREEN);
assert.equal(colourHex("FIROZI GREEN"),CATALOGUE_FIROZA_GREEN);
assert.equal(colourHex("Ice Green"),CATALOGUE_ICE_GREEN);
assert.equal(colourHex("Baby Blue"),CATALOGUE_BABY_BLUE);
assert.equal(colourHex("Dark Blue"),CATALOGUE_DARK_BLUE);
assert.equal(new Set(catalogueShades.map(colourSwatch)).size,4);
assert.ok(catalogueShades.every(c=>state.colors.includes(c)));
assert.ok(product.colors.includes("Green")); // preserve legacy product configuration
assert.ok(!product.colors.includes("Firoza Green")); // do not invent item availability
for(const [code,shade] of [["S262","Firoza Green"],["G504","Orange"],["B220","Orange"],["B223","Orange"],["PB015","Firoza Green"],["S60","Firoza Green"],["C307","Baby Blue"],["P007","Dark Blue"],["B010","Dark Blue"],["S275","Dark Blue"]]){
 const photo=catalogueVariantPhoto(code,shade);
 assert.ok(photo&&existsSync("public"+photo),code+" "+shade);
}
assert.equal(catalogueVariantPhoto("S262","Ice Green"),undefined);
for(const hex of catalogueHexes){
 for(const source of [[220,50,60],[30,60,170]]){
  const data=new Uint8ClampedArray([255,255,255,255,...source,255,5,5,5,255]);
  recolourPixels(data,hex);
  assert.deepEqual([...data.slice(0,4)],[255,255,255,255]);
  assert.deepEqual([...data.slice(8)],[5,5,5,255]);
  const target=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  assert.ok(target.every((c,i)=>Math.abs(c-data[i+4])<5));
 }
}
console.log("Five catalogue shade references, asset paths and non-destructive master registration passed.");
