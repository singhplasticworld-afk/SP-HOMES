import assert from "node:assert/strict";
import {initial,apply,normalize} from "../lib/operations";
import {cleanSnapshot,monthWindows,reconcileInvoices,type TallyVoucher,type InvoiceSnapshot} from "../lib/tally-invoices";
const state=normalize(initial()),pack=20;
state.products=[{code:"C017",name:"Test item",pack,colors:["Blue","Pink"],dealerRate:100,min:0}];
state.orders=[
 {id:"blue",orderId:"SO1-ID",ref:"SO1",date:"2026-12-01",party:"QA Distributor",code:"C017",color:"Blue",pcs:5*pack,packedAt:pack,remaining:2*pack},
 {id:"pink",orderId:"SO1-ID",ref:"SO1",date:"2026-12-01",party:"QA Distributor",code:"C017",color:"Pink",pcs:5*pack,packedAt:pack,remaining:3*pack}
];
state.dispatch=[{id:"dn-b",orderLineId:"blue",ref:"SO1",party:"QA Distributor",code:"C017",color:"Blue",pcs:3*pack,deliveryNote:"DN1"},{id:"dn-p",orderLineId:"pink",ref:"SO1",party:"QA Distributor",code:"C017",color:"Pink",pcs:2*pack,deliveryNote:"DN1"}];
const blue={item:"C017",colour:"Blue",orderRef:"SO1",deliveryNote:"DN1",qtyText:"2 Box",quantity:2,unit:"BOX"};
const pink={...blue,colour:"Pink",qtyText:"1 Box",quantity:1};
const voucher:TallyVoucher={guid:"INVOICE-1",alterId:1,number:"INV1",date:"2026-12-02",party:"QA Distributor",lines:[blue,pink]};
const snap:InvoiceSnapshot={month:"2026-12",through:"2026-12-26",receivedAt:1,vouchers:[voucher]};
const original=JSON.stringify(state);
const result=reconcileInvoices(state,[snap]);
assert.deepEqual(result.rows.map(r=>[r.colour,r.ordered/pack,r.dispatched/pack,r.invoiced/pack,r.outstanding/pack,r.pendingDispatch/pack,r.dispatchedUninvoiced/pack]),[
 ["Blue",5,3,2,3,2,1],["Pink",5,2,1,4,3,1]
]);
assert.equal(JSON.stringify(state),original);
assert.equal(reconcileInvoices(state,[snap,snap]).rows[0].invoiced,40);
const altered={...snap,receivedAt:2,vouchers:[{...voucher,alterId:2,lines:[{...blue,quantity:1,qtyText:"1 Box"}]}]};
assert.equal(reconcileInvoices(state,[snap,altered]).rows[0].invoiced,20);
assert.equal(reconcileInvoices(state,[{...snap,vouchers:[]}]).rows[0].outstanding,100);
const onlyNote={...voucher,lines:[{...blue,orderRef:"",qtyText:"15 PCS",quantity:15,unit:"PCS"}]};
assert.equal(reconcileInvoices(state,[{...snap,vouchers:[onlyNote]}]).rows[0].invoiced,15);
const invalid={...voucher,lines:[{...blue,colour:"Green"},{...pink,orderRef:"SO999"},{...blue,orderRef:"",deliveryNote:""},{...blue,quantity:null,unit:""},{...blue,quantity:3,unit:"KG"}]};
const rejected=reconcileInvoices(state,[{...snap,vouchers:[invalid]}]);
assert.equal(rejected.unmatched.length,5);assert.equal(rejected.rows[0].invoiced,0);
assert.equal(reconcileInvoices(state,[{...snap,vouchers:[{...voucher,party:"Other party"}]}]).unmatched.length,2);
state.orders[0].submitter="distributor:linked";assert.equal(reconcileInvoices(state,[{...snap,vouchers:[{...voucher,party:"Tally Ledger"}]}],[{distributorId:"linked",ledger:"Tally Ledger"}]).rows[0].invoiced,40);
const over=reconcileInvoices(state,[{...snap,vouchers:[{...voucher,lines:[{...blue,quantity:6}]}]}]).rows[0];assert.equal(over.outstanding,0);assert.equal(over.variance,"Invoiced exceeds ordered");
assert.deepEqual(monthWindows(state.orders,"2027-01-04"),[{month:"2026-12",from:"2026-12-01",through:"2026-12-31"},{month:"2027-01",from:"2027-01-01",through:"2027-01-04"}]);
const w={month:"2026-12",from:"2026-12-01",through:"2026-12-26"};
assert.deepEqual(cleanSnapshot([voucher],w),[voucher]);assert.throws(()=>cleanSnapshot([voucher,voucher],w));assert.throws(()=>cleanSnapshot([{...voucher,date:"2026-11-01"}],w));assert.throws(()=>cleanSnapshot([{...voucher,lines:[{...blue,quantity:-2}]}],w));
state.stock=[{code:"C017",color:"Blue",rack:"A-01",pcs:200},{code:"C017",color:"Pink",rack:"A-01",pcs:200}];
apply(state,{type:"dispatchBatch",orderKey:"order:SO1-ID",date:"2026-12-03",lines:[{order:"blue",qty:1,unit:"BDL",rack:"A-01"},{order:"pink",qty:1,unit:"BDL",rack:"A-01"}]});
assert.ok(state.dispatch[0].deliveryNote.startsWith("DN-"));assert.equal(state.dispatch[0].deliveryNote,state.dispatch[1].deliveryNote);
assert.equal(state.orders[0].remaining,20);assert.equal(state.stock[0].pcs,180);assert.equal(reconcileInvoices(state,[snap]).rows[0].outstanding,60);
console.log("Invoice outstanding: handwritten example, physical dispatch independence, note matching, duplicate/altered/cancelled vouchers, mismatch review, batch packing snapshot and date windows passed.");
