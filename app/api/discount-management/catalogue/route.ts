import {response,getState,isOwner} from "../../../../lib/state-server";
import {distributor,activeAccount} from "../../../../lib/distributor-auth";
import {discountConfig,engineActive,indiaDate,ruleActive} from "../../../../lib/discount-v2";
import {quoteV2} from "../../../../lib/discount-v2-pricing";

export async function GET(req:Request){
 const owner=await isOwner(req),account=owner?null:await distributor(req);
 if(!owner&&!account)return response({error:"Sign in to see your product offers."},403);
 try{
  const requested=new URL(req.url).searchParams.get("distributorId")||"",id=account?.id||requested;
  if(!id)return response({active:false,offers:[]});
  if(account&&requested&&requested!==account.id)return response({error:"Your product offers are private."},403);
  if(!await activeAccount(id))return response({error:"Distributor is unavailable."},400);
  const {state}=await getState();if(!engineActive(state))return response({active:false,offers:[]});
  const today=indiaDate(),rules=discountConfig(state).rules,offers=[];
  for(const p of state.products){if(!p.dealerRate||!p.pack||!p.colors?.length)continue;
   const slabs=rules.filter(r=>r.type==="QD"&&r.code===p.code&&ruleActive(r,today)).map(r=>({threshold:r.threshold,thresholdType:r.thresholdType,firstBdl:r.threshold+(r.thresholdType===">"?1:0),percent:r.percent,until:r.noExpiry?"":r.end})).sort((a,b)=>a.firstBdl-b.firstBdl);
   for(const color of p.colors){const q=quoteV2(state,[{code:p.code,color,pcs:p.pack,pack:p.pack,rate:p.dealerRate}],id,today)[0];
    const applied=q.discountV2.rules.map(x=>rules.find(r=>r.id===x.id)).filter((r):r is typeof rules[number]=>!!r);
    offers.push({code:p.code,color,originalRate:p.dealerRate,netBasicPaise:Math.round(q.discountV2.beforeQdPaise/p.pack),dd:q.discountV2.dd,sid:q.discountV2.sid,sku:q.discountV2.sku,schemeNames:applied.map(r=>r.name),validUntil:applied.filter(r=>!r.noExpiry).map(r=>r.end).sort()[0]||"",qdSlabs:slabs});
   }
  }
  return response({active:true,offers});
 }catch(e){return response({error:e instanceof Error?e.message:"Product offers unavailable."},400)}
}