import assert from "node:assert/strict";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import DistributorOrderEditor from "../app/distributor-order-editor";
import {blankOrderGroup,commitDistributorItem,orderDraft} from "../lib/order-draft";

const products=[
 {code:"C017",name:"Example Bucket",category:"Bucket",pack:10,colors:["Blue","Pink"],dealerRate:100},
 {code:"R506",name:"Example Stool",category:"Stool",pack:20,colors:["Orange"],dealerRate:50},
];
const first={...blankOrderGroup(),code:"C017",quantities:{Blue:"5",Pink:"2"}};
const second={...blankOrderGroup(),code:"R506",quantities:{Orange:"3"}};
const empty=blankOrderGroup();
const savedFirst=commitDistributorItem([],first,products);
assert.equal(savedFirst.error,"");
assert.deepEqual(savedFirst.groups,[first]);
const savedSecond=commitDistributorItem(savedFirst.groups,second,products);
assert.equal(savedSecond.error,"");
assert.deepEqual(savedSecond.groups,[first,second]);
assert.deepEqual(orderDraft(savedSecond.groups,products).lines,[{code:"C017",color:"Blue",qty:"5"},{code:"C017",color:"Pink",qty:"2"},{code:"R506",color:"Orange",qty:"3"}]);
const edited={...first,quantities:{Blue:"4",Pink:"2"}};
const updated=commitDistributorItem(savedSecond.groups,edited,products);
assert.deepEqual(updated.groups,[edited,second]);
assert.deepEqual(savedSecond.groups,[first,second]);
for(const invalid of [empty,{...first,id:"duplicate"},{...first,quantities:{Blue:"1.5"}},{...first,quantities:{Blue:"0"}},{...first,quantities:{Unknown:"1"}}]){
 const result=commitDistributorItem(savedSecond.groups,invalid,products);
 assert.ok(result.error);assert.equal(result.groups,savedSecond.groups);
}
const props={products,groups:savedSecond.groups,entry:empty,onGroups:()=>{},onEntry:()=>{},loading:false,error:"",retry:()=>{}};
const html=renderToStaticMarkup(createElement(DistributorOrderEditor,props));
assert.ok(html.indexOf("Add New Product")<html.indexOf("Order Items"));
assert.ok(html.indexOf("Order Items")<html.indexOf("5 BDL · 50 PCS"));
assert.ok(html.includes("2 BDL · 20 PCS")&&html.includes("3 BDL · 60 PCS"));
assert.ok(html.includes('aria-label="Edit C017"')&&html.includes('aria-label="Remove R506"'));
assert.ok(html.includes('data-testid="distributor-order-entry-panel"'));
const editHtml=renderToStaticMarkup(createElement(DistributorOrderEditor,{...props,entry:edited}));
assert.ok(editHtml.indexOf("Edit Product")<editHtml.indexOf("Order Items"));
assert.ok(editHtml.includes("Save Changes"));
console.log("Distributor order editor: top entry, multiple colours, committed items below, editing, validation and immutable existing groups verified.");
