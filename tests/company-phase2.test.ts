import assert from "node:assert/strict";
import {applyPhase2,fulfilment,phase2View,repeatOptions,type Phase2Record} from "../lib/company-phase2";
import {type Order,type Actor,priceSecondary} from "../lib/company-sales";
const actor:Actor={mode:"distributor",distributorId:"A"},now=Date.now();
const p=priceSecondary(100,10,0,0,10);
const o:Order={id:"order",kind:"order",salesmanId:"E",distributorId:"A",retailerId:"R",date:"2026-12-25",at:now,dutyId:"d",visitId:"v",lines:[{code:"P",name:"P",color:"Blue",pcs:10,dp:100,discount:0,...p}],orderDiscount:0,totalPaise:p.totalPaise,basicPaise:p.basicPaise,gstPaise:p.gstPaise,discountPaise:0,status:"Booked",note:"",requestId:crypto.randomUUID()};
let rows:Phase2Record[]=[],order=o;
function move(move:string,pcs=0){const r=applyPhase2(rows,[order],actor,{action:"move",orderId:o.id,requestId:crypto.randomUUID(),move,note:"Test",lines:pcs?[{index:0,pcs}]:[]});rows.push(r.record);order=r.order!;}
assert.equal(fulfilment(order,[]).status,"Booked");
assert.throws(()=>move("deliver",1));move("accept");assert.equal(fulfilment(order,phase2View(rows,actor).moves).status,"Accepted");
move("deliver",4);assert.equal(fulfilment(order,phase2View(rows,actor).moves).status,"Partially delivered");
assert.throws(()=>move("return",5));move("return",1);move("cancel",2);move("deliver",4);
const state=fulfilment(order,phase2View(rows,actor).moves);assert.equal(state.status,"Closed / part cancelled");assert.equal(state.pending,0);assert.equal(state.delivered,8);assert.equal(state.returned,1);assert.equal(state.cancelled,2);assert.equal(state.netValue,70000);
assert.equal(phase2View(rows,{mode:"distributor",distributorId:"B"}).moves.length,0);
const legacy={...o,status:"Completed" as const};assert.equal(fulfilment(legacy,[]).delivered,10);
const rec=repeatOptions([o],"R",[{code:"P",name:"P",colors:["Blue"],pack:10,dealerRate:100}]);assert.equal(rec.repeat[0].pcs,10);
console.log("Phase 2 pure tests passed.");
