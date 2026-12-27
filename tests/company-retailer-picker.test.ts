import assert from "node:assert/strict";
import {assignedRetailers,retailerMatches,retailerNextStep} from "../lib/company-retailer-picker";
import type {Shop,Dist} from "../lib/company-sales";

const ds:Dist[]=[{id:"mapped",firm:"Mapped distributor",city:"Halol",status:"active"},{id:"inactive",firm:"Inactive distributor",city:"Halol",status:"disabled"},{id:"empty",firm:"No outlets",city:"",status:"active"}];
const make=(id:string,distributorId:string):Shop=>({id,distributorId,date:"2026-12-26",at:1,kind:"retailer",name:"Kuber Retail Outlet",city:"Halol",address:"Market road",phone:"12345678",beat:"Main Road",sourceOutletId:"OUT-23"});
const stores=[make("ok","mapped"),make("inactive","inactive"),make("unassigned","other")];
assert.deepEqual(assignedRetailers(stores,ds).map(s=>s.id),["ok"]);
assert.ok(retailerMatches(stores[0],"  KUBER halol  "));
assert.ok(retailerMatches(stores[0],"out-23"));
assert.ok(retailerMatches(stores[0],"4567"));
assert.ok(!retailerMatches(stores[0],"kuber surat"));
assert.equal(retailerNextStep(false,false,false),"attendance");
assert.equal(retailerNextStep(true,false,false),"checkin");
assert.equal(retailerNextStep(true,false,true),"checkout");
assert.equal(retailerNextStep(false,true,false),"closed");
console.log("Retailer picker verified: assigned scope, search, off-duty selection, active visit and completed duty.");
