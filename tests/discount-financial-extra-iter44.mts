// Pure TEST fixtures for 100% FD allocation and actual backdated dispatch eligibility.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {initial} from '../lib/operations';
import {emptyDiscountConfig,validateRule,indiaDate,DISCOUNT_ENGINE_VERSION} from '../lib/discount-v2';
import {quoteV2,freightQuote} from '../lib/discount-v2-pricing';
import {dispatchPlanAction} from '../lib/dispatch-plan-actions';
import {orderKey} from '../lib/order-groups';
const results:any[]=[];
async function check(name:string,fn:()=>unknown){try{await fn();results.push({name,passed:true});console.log('PASS '+name)}catch(e){results.push({name,passed:false,details:String(e)});console.log('FAIL '+name+': '+String(e))}}
const state=initial(),today=indiaDate();
state.discountV2={...emptyDiscountConfig(),enabled:true,activationAt:'2020-01-01T00:00:00Z'};
state.products.push({id:'TEST_EXTRA',code:'TEST_EXTRA',name:'TEST Extra',category:'TEST',colors:['Blue'],pack:1,dealerRate:1.18});
const rule=validateRule({type:'FD',percent:100,state:'Rajasthan',start:'2020-01-01',noExpiry:true,status:'active'},state,['TEST_A'],'TEST Admin');state.discountV2.rules=[rule];
await check('100% tiny FD allocations are bounded, nonnegative and sum exactly',()=>{
 for(let n=1;n<=50;n++){
  const rows=Array.from({length:n},(_,i)=>({order:{id:'TEST_'+i,code:'TEST_EXTRA',pcs:1,remaining:1,pricingVersion:DISCOUNT_ENGINE_VERSION,discountV2:{afterQdPaise:i%4},gstRate:18},pcs:1}));
  const f=freightQuote(state,rows,'TEST_A','Rajasthan','',undefined,'TEST');
  assert.equal(f.taxablePaise,0);assert.equal(f.grossPaise,0);
  assert.equal(Object.values(f.byOrderLine).reduce((n,l)=>n+l.freightPaise,0),f.discountPaise);
  assert.ok(Object.values(f.byOrderLine).every(l=>l.freightPaise>=0&&l.freightPaise<=l.basicPaise));
 }
});
await check('backdated actual dispatch uses transaction date, not execution clock, for FD eligibility',()=>{
 rule.percent=7;state.discountV2!.freight={...state.discountV2!.freight,start:today,noExpiry:true};
 const q=quoteV2(state,[{code:'TEST_EXTRA',color:'Blue',pcs:10,pack:1,rate:1.18}],'TEST_A',today)[0];
 const o={...q,id:'TEST_ORDER',ref:'TEST_SO',date:'2020-01-01',party:'TEST Buyer',city:'Jaipur, Rajasthan',remaining:10,packedAt:1,pricingVersion:DISCOUNT_ENGINE_VERSION,submitter:'distributor:TEST_A'};state.orders=[o];state.racks.push('TEST_RACK');state.stock.push({id:'TEST_STOCK',code:o.code,color:o.color,rack:'TEST_RACK',pcs:10,pack:1});state.dispatchPlans=[];
 const send=(a:any)=>dispatchPlanAction(state,{...a,erpActor:{name:'TEST Admin',role:'Admin'}});
 send({type:'saveDispatchPlan',orderKey:orderKey(o),date:'2020-01-02',vehicle:'TEST Truck',deliveryNote:'TEST_DN',shipToState:'Rajasthan',truckLoad:'all',notes:'TEST',lines:[{code:o.code,color:o.color,qty:10,unit:'BDL',rack:'TEST_RACK'}]});
 const plan=state.dispatchPlans![0];for(const type of ['submitDispatchPlan','approveDispatchPlan','executeDispatchPlan'])send({type,planId:plan.id,expectedVersion:plan.version,date:'2020-01-02'});
 assert.equal(plan.status,'Dispatched');assert.equal(plan.freightV2!.discountPaise,0,JSON.stringify({dispatchDate:'2020-01-02',eligibleStart:today,freight:plan.freightV2}));
});
fs.writeFileSync('test_reports/financial_extra_iter44.json',JSON.stringify(results,null,2));
assert.ok(results.every(r=>r.passed));