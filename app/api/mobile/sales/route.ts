import {GET as distributorRead,POST as distributorWrite} from "../../distributor-order/route";
import {GET as salesmanRead,POST as salesmanWrite} from "../../sfa/route";
import {GET as companyRead,POST as companyWrite} from "../../company-sales/route";
import {mobileActor} from "../../../../lib/mobile-session";
import {mobileForward,mobileError,mobileOptions} from "../../../../lib/mobile-api";
export const OPTIONS=mobileOptions;
async function route(req:Request){
 const actor=await mobileActor(req);
 if(!actor)return mobileError("Mobile login required.",401);
 const handler=actor.realm==="distributor"?(req.method==="GET"?distributorRead:distributorWrite):
  actor.realm==="salesman"?(req.method==="GET"?salesmanRead:salesmanWrite):
  actor.realm==="company-sales"?(req.method==="GET"?companyRead:companyWrite):null;
 return handler?mobileForward(req,[actor.realm],handler):mobileError("This account cannot open sales.",403);
}
export const GET=route;
export const POST=route;