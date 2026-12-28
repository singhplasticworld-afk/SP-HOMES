import assert from "node:assert/strict";
import {initial,normalize} from "../lib/operations";
import {draftLinesFromOrder,parseDispatchLines,type DispatchPlan} from "../lib/dispatch-plans";
import {dispatchDraftPayload,editableDispatchLines} from "../lib/dispatch-editor";

const state=normalize(initial()),p=state.products.find(p=>p.colors.includes("Blue"))!;
state.orders=[{id:"TEST_L1",orderId:"TEST_ORDER",ref:"TEST_SO",code:p.code,color:"Blue",remaining:p.pack*2,pcs:p.pack*2}];
const key="order:TEST_ORDER",whole=draftLinesFromOrder(state,key);
assert.deepEqual(whole.map(l=>[l.code,l.color,l.qty,l.unit]),[[p.code,"Blue","2","BDL"]]);
assert.deepEqual(dispatchDraftPayload(state,{lines:whole}).lines.map(l=>[l.qty,l.unit]),[[2,"BDL"]]);
state.orders[0].remaining=p.pack+1;
const partial=draftLinesFromOrder(state,key);assert.equal(partial[0].qty,"");assert.equal(partial[0].legacyPcs,p.pack+1);
assert.match(dispatchDraftPayload(state,{lines:partial}).error,/not a whole BDL/);
assert.deepEqual(dispatchDraftPayload(state,{lines:[{...partial[0],qty:"1"}]}).lines.map(l=>[l.qty,l.unit]),[[1,"BDL"]]);
assert.throws(()=>parseDispatchLines(state,[{code:p.code,color:"Blue",qty:p.pack,unit:"PCS"}]),/BDL only/);
assert.equal(parseDispatchLines(state,[{code:p.code,color:"Blue",qty:1,unit:"BDL"}])[0].pcs,p.pack);
const old={lines:[{id:"TEST_LINE",code:p.code,color:"Blue",pcs:p.pack+1,pack:p.pack,rack:""}]} as DispatchPlan;
assert.equal(editableDispatchLines(state,old)[0].qty,"");assert.equal(editableDispatchLines(state,old)[0].legacyPcs,p.pack+1);
console.log("PASS dispatch linked order BDL conversion, partial adjustment, PCS rejection and saved-plan legacy editing");