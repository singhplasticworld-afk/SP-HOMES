import {response} from "../../../lib/state-server";
import {sameOrigin} from "../../../lib/distributor-auth";
import {getActor} from "../../../lib/company-sales-server";
import {readPhase1View,writePhase1} from "../../../lib/company-phase1-server";
export async function GET(req:Request){try{const actor=await getActor(req);if(!actor)return response({error:"Sign in to access sales planning."},401);return response(await readPhase1View(actor))}catch{return response({error:"Unable to load sales planning data."},503)}}
export async function POST(req:Request){if(!sameOrigin(req))return response({error:"Invalid request origin."},403);try{const actor=await getActor(req);if(!actor)return response({error:"Sign in required."},401);if(actor.mode!=="admin")return response({error:"Admin login required."},403);const raw=await req.text();if(raw.length>100000)return response({error:"Request too large."},413);return response(await writePhase1(actor,JSON.parse(raw)))}catch(e){const message=e instanceof Error?e.message:"Unable to save.";return response({error:/D1_ERROR|SQLITE/i.test(message)?"Unable to save. Contact Admin.":message},400)}}
