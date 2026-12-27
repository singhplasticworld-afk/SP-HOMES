import assert from "node:assert/strict";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {CompanyOrderProducts} from "../app/company-order-editor";
import {companyOrderDraft,commitCompanyOrderItem,newCompanyOrderGroup,groupsFromRepeat} from "../lib/company-order-draft";
import {priceSecondary,type CompanyProduct} from "../lib/company-sales";

const products:CompanyProduct[]=[
 {code:"C017",name:"Example bucket",pack:10,colors:["Blue","Pink"],dealerRate:100},
 {code:"R506",name:"Example stool",pack:20,colors:["Orange"],dealerRate:80},
];
const blank=newCompanyOrderGroup(),first={...newCompanyOrderGroup(),code:"C017",discount:"5",quantities:{Blue:"5",Pink:"2"}},second={...newCompanyOrderGroup(),code:"R506",quantities:{Orange:"3"}};
const one=commitCompanyOrderItem([],first,products,"2",10);
assert.equal(one.error,"");
const two=commitCompanyOrderItem(one.groups,second,products,"2",10);
assert.equal(two.error,"");
assert.deepEqual(two.groups,[first,second]);
assert.deepEqual(one.groups,[first]); // No earlier entry mutation.
const draft=companyOrderDraft(two.groups,products,"2",10);
assert.equal(draft.error,"");
assert.deepEqual(draft.lines,[{code:"C017",color:"Blue",pcs:5,discount:5},{code:"C017",color:"Pink",pcs:2,discount:5},{code:"R506",color:"Orange",pcs:3,discount:0}]);
for(const key of ["totalPaise","basicPaise","gstPaise","discountPaise"] as const){
 assert.equal(draft.totals[key],draft.lines.reduce((sum,l)=>sum+priceSecondary(products.find(p=>p.code===l.code)!.dealerRate!,l.pcs,l.discount,2,10)[key],0));
}
const edited={...first,quantities:{Blue:"7",Pink:"2"}};
const updated=commitCompanyOrderItem(two.groups,edited,products,"2",10);
assert.deepEqual(updated.groups,[edited,second]);
assert.deepEqual(two.groups,[first,second]);
for(const invalid of [blank,{...first,id:"duplicate"},{...first,quantities:{Blue:"-1",Pink:"2"}},{...first,quantities:{Blue:"1.5"}},{...first,quantities:{Blue:"0"}},{...first,quantities:{Unknown:"1"}},{...first,discount:"11"},{...first,discount:""}]){
 const r=commitCompanyOrderItem(two.groups,invalid,products,"2",10);assert.ok(r.error);assert.equal(r.groups,two.groups);
}
assert.ok(companyOrderDraft(two.groups,products,"9",10).error); // Admin combined cap.
assert.ok(companyOrderDraft(two.groups,products,"",10).error);
const repeated=groupsFromRepeat(draft.lines);
assert.deepEqual(repeated.map(g=>[g.code,g.discount,g.quantities]),[["C017","0",{Blue:"5",Pink:"2"}],["R506","0",{Orange:"3"}]]);
const largeProducts=Array.from({length:101},(_,i)=>({code:"P"+i,name:"P"+i,pack:1,colors:["Blue"],dealerRate:1}));
const largeGroups=largeProducts.map((p,i)=>({id:"id"+i,code:p.code,discount:"0",quantities:{Blue:"1"}}));
assert.ok(commitCompanyOrderItem(largeGroups.slice(0,100),largeGroups[100],largeProducts,"0",10).error);
const props={products,groups:two.groups,entry:blank,onEntry:()=>{},onGroups:()=>{},orderDiscount:"2",cap:10,busy:false,notice:"",onNotice:()=>{}};
const html=renderToStaticMarkup(createElement(CompanyOrderProducts,props));
assert.ok(html.indexOf("Add New Product /")<html.indexOf("Order Items /"));
assert.ok(html.indexOf("Order Items /")<html.indexOf("5 PCS"));
assert.ok(html.includes("2 PCS")&&html.includes("3 PCS")&&html.includes("Item discount 5%"));
assert.ok(html.includes('aria-label="Edit C017"')&&html.includes('aria-label="Remove R506"'));
const edit=renderToStaticMarkup(createElement(CompanyOrderProducts,{...props,entry:edited}));
assert.ok(edit.indexOf("Edit Product /")<edit.indexOf("Order Items /"));
assert.ok(edit.includes("Save Changes")&&edit.includes('aria-label="C017 Blue PCS"'));
console.log("Salesman PCS composer: top entry, multi-colour order, discounts, pricing parity, editing, line limits, repeat order and immutable drafts verified.");
