// Independent money/date/PDF edge checks; pure synthetic state, never persistent D1.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {initial} from '../lib/operations';
import {emptyDiscountConfig,validateRule,indiaDate,DISCOUNT_ENGINE_VERSION} from '../lib/discount-v2';
import {quoteV2,freightQuote} from '../lib/discount-v2-pricing';
import {salesOrderDocument,dispatchDocument,commercialTotals} from '../lib/commercial-documents';
import {commercialPDF} from '../lib/commercial-pdf';
import {orderKey} from '../lib/order-groups';

const results:{name:string;passed:boolean;details:string}[]=[];
async function check(name:string,fn:()=>unknown|Promise<unknown>){try{await fn();results.push({name,passed:true,details:''});console.log('PASS '+name)}catch(e){results.push({name,passed:false,details:String(e)});console.log('FAIL '+name+': '+String(e))}}
const state=initial();state.products.push({id:'TEST_EDGE',code:'TEST_EDGE',name:'TEST Edge',category:'TEST',colors:['Blue','Red'],pack:1,dealerRate:1.18});
state.discountV2={...emptyDiscountConfig(),enabled:true,activationAt:'2020-01-01T00:00:00Z'};
const add=(raw:any)=>{const r=validateRule({name:'TEST edge',start:'2020-01-01',noExpiry:true,status:'active',...raw},state,['TEST_A'],'TEST Admin');state.discountV2!.rules.push(r);return r};
add({type:'FD',state:'Rajasthan',percent:50});
await check('FD allocation never produces a negative line deduction',()=>{
 const rows=Array.from({length:4},(_,i)=>({order:{id:'TEST_'+i,code:'TEST_EDGE',pcs:1,remaining:1,pricingVersion:DISCOUNT_ENGINE_VERSION,discountV2:{afterQdPaise:1},gstRate:18},pcs:1}));
 const f=freightQuote(state,rows,'TEST_A','Rajasthan','Jaipur, Rajasthan',undefined,'TEST');
 assert.ok(Object.values(f.byOrderLine).every(l=>l.freightPaise>=0),JSON.stringify(f.byOrderLine));
});
await check('Highest first-eligible QD slab wins independently of insertion order',()=>{
 add({type:'QD',code:'TEST_EDGE',threshold:5,thresholdType:'>=',percent:5});add({type:'QD',code:'TEST_EDGE',threshold:5,thresholdType:'>',percent:10});
 const q=quoteV2(state,[{code:'TEST_EDGE',color:'Blue',pcs:6,pack:1,rate:1.18}],'TEST_A',indiaDate());
 assert.equal(q[0].discountV2.qd,10);
});
state.discountV2.rules=state.discountV2.rules.filter(r=>r.type==='FD');
add({type:'DD',percent:13.33});add({type:'SID',code:'TEST_EDGE',percent:7.77});add({type:'SKU',code:'TEST_EDGE',color:'Blue',percent:11.11});add({type:'QD',code:'TEST_EDGE',percent:9.99,threshold:0,thresholdType:'>'});
await check('Partial PDF taxable reconciles to freight snapshot for all allocations',()=>{
 for(let n=2;n<=20;n++){
  const q=quoteV2(state,[{code:'TEST_EDGE',color:'Blue',pcs:n,pack:1,rate:1.18}],'TEST_A',indiaDate())[0];
  const o={...q,id:'TEST_ORDER',ref:'TEST_SO',date:indiaDate(),party:'TEST Buyer',remaining:n,packedAt:1,pricingVersion:DISCOUNT_ENGINE_VERSION,submitter:'distributor:TEST_A'};
  state.orders=[o];state.dispatch=[];
  for(let pcs=1;pcs<n;pcs++){
   const f=freightQuote(state,[{order:o,pcs}],'TEST_A','Rajasthan','Jaipur, Rajasthan',undefined,'TEST');
   state.dispatch=[{id:'TEST_DISPATCH_ROW',dispatchPlanId:'TEST_PLAN',dispatchId:'TEST_DISPATCH',orderLineId:o.id,orderKey:orderKey(o),pcs,code:o.code,color:o.color,date:indiaDate()}];
   const plan:any={id:'TEST_PLAN',dispatchId:'TEST_DISPATCH',status:'Dispatched',orderKey:orderKey(o),freightV2:f};
   const t=commercialTotals(dispatchDocument(state,plan).lines);
   assert.equal(t.basic,f.taxablePaise,JSON.stringify({n,pcs,pdfBasic:t.basic,freightTaxable:f.taxablePaise}));
   state.dispatch=[];
  }
 }
});
await check('Generate V2 PDF with embedded PNG photo',async()=>{
 const o=state.orders[0];o.remarks='TEST_REMARK_MUST_APPEAR';const d=salesOrderDocument(state,orderKey(o));
 const png=new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lR8AAAAASUVORK5CYII=','base64'));
 const b=await commercialPDF(d,{TEST_EDGE:png});fs.writeFileSync('test_reports/v2_photo_remarks_iter43.pdf',b);assert.ok(b.length>1000);
});
fs.writeFileSync('test_reports/discount_edges_iter43.json',JSON.stringify(results,null,2));
assert.equal(results.filter(r=>!r.passed).length,0,'Independent edge failures; see discount_edges_iter43.json');