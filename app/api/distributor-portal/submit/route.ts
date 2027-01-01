import {distributor,activeAccount,sameOrigin} from "../../../../lib/distributor-auth";
import {linkedCompany} from "../../../../lib/primary-workflow-server";
import {getState,response} from "../../../../lib/state-server";
import {cartInputs,portalRows} from "../../../../lib/distributor-portal";
import {POST as submitExistingOrder} from "../../distributor-order/route";
import {pricingVersion} from "../../../../lib/discount-v2";

export async function POST(req:Request){if(!sameOrigin(req))return response({error:"Invalid request origin."},403);const session=await distributor(req);if(!session)return response({error:"Sign in to submit your own Sales Order."},401);const account=await activeAccount(session.id);if(!account||!await linkedCompany(session.id))return response({error:"A mapped, active distributor account is required."},403);
 try{const body=await req.json() as Record<string,unknown>;if(!body||typeof body!=="object"||Array.isArray(body))throw Error("Review your cart before submitting.");const {state}=await getState(),rows=portalRows(state,body.lines),inputs=cartInputs(state,rows),requestId=String(body.requestId||""),signature=String(body.expectedQuote||""),remarks=String(body.remarks||"").trim();if(!rows.length||!signature||signature.length!==64||remarks.length>500)throw Error("Requote your complete cart and confirm the current total before submitting.");
  const delegated=new Request(new URL("/api/distributor-order",req.url),{method:"POST",headers:{"Content-Type":"application/json","Origin":new URL(req.url).origin,"Cookie":req.headers.get("cookie")||""},body:JSON.stringify({requestId,expectedQuote:signature,pricingVersion:pricingVersion(state),remarks,party:account.firm,contact:account.contact,city:account.city,lines:inputs})});
  return submitExistingOrder(delegated);
 }catch(e){return response({error:e instanceof Error?e.message:"Your cart was retained. Requote and retry."},400)}
}