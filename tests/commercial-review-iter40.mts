// Independent supplemental PDF layout and QD boundary review; synthetic data only.
import assert from "node:assert/strict";
import fs from "node:fs";
import {commercialPDF,warehousePDF} from "../lib/commercial-pdf";
import {commercialTotals,type CommercialDocument,type CommercialLine} from "../lib/commercial-documents";
import {emptyPrimaryDiscounts,validatePrimaryDiscounts,primaryPolicy,quotePrimaryOrder,emptyDiscountChoices} from "../lib/primary-discounts";

const line:CommercialLine={code:"TEST_SKU",name:"TEST Product",hsn:"3924",color:"Blue",rack:"A-01",pack:25,pcs:25,basicRatePaise:400,discount1:0,discount2:0,deadStockPercent:0,qdPercent:0,originalBasicPaise:10000,side1Paise:0,side2Paise:0,deadStockPaise:0,beforeQdPaise:10000,qdPaise:0,freightPaise:0,cashPaise:0,basicPaise:10000,taxPaise:1800,gstRate:18};
const doc:CommercialDocument={kind:"order",reference:"TEST_REVIEW",date:"2026-12-31",orderRef:"TEST_REVIEW",orderDate:"2026-12-31",party:"TEST Buyer",address:"TEST Road",city:"TEST City",gstin:"03ABCDE1234F1Z5",remarks:"",vehicle:"",deliveryNote:"",lines:[line],partial:false};
for(const n of [1,15,50]){
 const d={...doc,lines:Array.from({length:n},(_,i)=>({...line,code:`TEST_${i}`,name:`TEST Product ${i}`}))};
 fs.writeFileSync(`test_reports/review_${n}_items_iter40.pdf`,await commercialPDF(d));
 assert.equal(commercialTotals(d.lines).original,n*10000);
}
const initial=emptyPrimaryDiscounts(),products=[{code:"TEST_SKU",colors:["Blue","Red"]}],rules=[{code:"TEST_SKU",minBdl:2,percent:5},{code:"TEST_SKU",minBdl:5,percent:3},{code:"TEST_SKU",minBdl:10,percent:0}];
const settings=validatePrimaryDiscounts({...initial,enabled:true,quantityRules:rules},products,[],initial),policy=primaryPolicy(settings,"TEST_BUYER");
const quote=(b:number)=>quotePrimaryOrder([{code:"TEST_SKU",color:"Blue",pcs:25,pack:25,rate:118},{code:"TEST_SKU",color:"Red",pcs:(b-1)*25,pack:25,rate:118}],policy,emptyDiscountChoices());
assert.ok(quote(2).every(l=>l.discount?.quantityPercent===5));
assert.ok(quote(5).every(l=>l.discount?.quantityPercent===3));
assert.ok(quote(10).every(l=>l.discount?.quantityPercent===0));
for(const minBdl of [0,-1,1.5,100001])assert.throws(()=>validatePrimaryDiscounts({...settings,quantityRules:[{code:"TEST_SKU",minBdl,percent:5}]},products,[],settings));
for(const percent of [-1,100.01,3.001])assert.throws(()=>validatePrimaryDiscounts({...settings,quantityRules:[{code:"TEST_SKU",minBdl:1,percent}]},products,[],settings));
assert.throws(()=>validatePrimaryDiscounts({...settings,quantityRules:[{code:"MISSING",minBdl:1,percent:5}]},products,[],settings));
fs.writeFileSync("test_reports/review_all_discounts_iter40.pdf",await commercialPDF({...doc,remarks:"TEST Remarks",lines:[{...line,originalBasicPaise:15000,side1Paise:1000,side2Paise:1000,deadStockPaise:1000,qdPaise:1000,freightPaise:500,cashPaise:500}]}));
fs.writeFileSync("test_reports/review_warehouse_iter40.pdf",await warehousePDF({kind:"warehouse",reference:"TEST_WH",date:doc.date,orderRef:doc.reference,party:doc.party,vehicle:"TEST_VEHICLE",deliveryNote:"TEST_WH",lines:[line]}));
console.log("PASS independent QD thresholds/rates/0% tier/validation; generated 1/15/50-line and all-discount PDFs for geometric review.");