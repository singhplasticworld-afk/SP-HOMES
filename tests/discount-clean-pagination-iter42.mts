// Clean 1/15/50-line PDF regression using saved GST-inclusive price snapshots only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {commercialPDF} from '../lib/commercial-pdf';
import {salesOrderDocument} from '../lib/commercial-documents';
import {initial} from '../lib/operations';
import {priceLine} from '../lib/pricing';
import {NEW_PRIMARY_PRICE_VERSION} from '../lib/new-primary-pricing';

for(const count of [1,15,50]){
 const state=initial();
 state.products=[{code:'TEST_SKU',name:'TEST Clean Product',pack:100,colors:['Blue'],dealerRate:118,hsn:'3924'}];
 state.orders=Array.from({length:count},(_,i)=>({id:'TEST_'+i,orderId:'TEST_ORDER',ref:'TEST_CLEAN_'+count,party:'TEST Buyer',date:'2026-12-31',code:'TEST_SKU',color:'Blue',pcs:100,packedAt:100,remaining:100,pricingVersion:NEW_PRIMARY_PRICE_VERSION,...priceLine(118,100)}));
 const doc=salesOrderDocument(state,'order:TEST_ORDER');
 const bytes=Buffer.from(await commercialPDF(doc));
 const file=`test_reports/clean_${count}_items_iter42.pdf`;fs.writeFileSync(file,bytes);
 const text=execFileSync('pdftotext',['-layout','-','-'],{input:bytes,encoding:'utf8'});
 assert.equal((text.match(/GRAND TOTAL \/ INR/g)||[]).length,1);
 assert.ok(!/DISCOUNT DETAILS|Disc\. 1|Disc\. 2|before QD|QD 0%|FD 0%|CD 0%/i.test(text));
 const pages=text.split('\f').filter(p=>p.trim());
 assert.ok(pages.every(p=>p.includes('Taxable')&&p.includes('SKU')));
 assert.ok(text.includes((11800*count).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})));
 console.log(`PASS clean ${count} items: ${pages.length} pages, saved total, repeated headings and no discount columns`);
}