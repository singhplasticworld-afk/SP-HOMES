// Pure saved-order PDF photo fixtures; no managed storage or persistent database calls.
import fs from 'node:fs';
import {initial} from '../lib/operations';
import {emptyDiscountConfig,DISCOUNT_ENGINE_VERSION} from '../lib/discount-v2';
import {quoteV2} from '../lib/discount-v2-pricing';
import {salesOrderDocument} from '../lib/commercial-documents';
import {orderKey} from '../lib/order-groups';
import {commercialPDF} from '../lib/commercial-pdf';
const state=initial();state.products.push({id:'TEST_IMAGE',code:'TEST_IMAGE',name:'TEST image',pack:1,dealerRate:118,colors:['Blue']});state.discountV2={...emptyDiscountConfig(),enabled:true,activationAt:'2020-01-01T00:00:00Z'};
const q=quoteV2(state,[{code:'TEST_IMAGE',color:'Blue',pcs:1,pack:1,rate:118}],'TEST_A','2026-12-01')[0];
const order={...q,id:'TEST_ORDER',ref:'TEST_SO_IMAGE',date:'2026-12-01',party:'TEST Buyer',remaining:1,packedAt:1,pricingVersion:DISCOUNT_ENGINE_VERSION};state.orders=[order];
for(const ext of ['png','jpeg','webp']){
 const pdf=await commercialPDF(salesOrderDocument(state,orderKey(order)),{TEST_IMAGE:new Uint8Array(fs.readFileSync(`test_reports/TEST_pdf_image_iter45.${ext}`))});
 fs.writeFileSync(`test_reports/TEST_pdf_image_iter45_${ext}.pdf`,pdf);
}