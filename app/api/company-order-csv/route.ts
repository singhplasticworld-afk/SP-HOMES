import {sameOrigin} from "../../../lib/distributor-auth";
import {companyData,getActor} from "../../../lib/company-sales-server";
import {orderFile,csvText} from "../../../lib/company-order-csv";
import type {Order} from "../../../lib/company-sales";
export async function POST(req:Request){
 const fail=(msg:string,status:number)=>new Response(msg,{status,headers:{"Cache-Control":"no-store"}});
 if(!sameOrigin(req))return fail("Invalid request origin.",403);
 try{
  const raw=await req.text();
  if(raw.length>700000)return fail("Please export a smaller date range.",413);
  const form=new URLSearchParams(raw), ids=form.getAll("id");
  if(!ids.length)return fail("Select an order.",400);
  const headers=new Headers(req.headers);
  if(form.get("mode")==="employee")headers.set("x-sp-company-sales","employee");
  const actor=await getActor(new Request(req.url,{headers}));
  if(!actor||actor.mode!==form.get("mode"))return fail("Sign in again and retry the export.",401);
  const data=await companyData(actor);
  const allowed=new Map(data.records.filter((r):r is Order=>r.kind==="order").map(o=>[o.id,o]));
  if(ids.some(id=>!allowed.has(id)))return fail("Refresh your order list and try again.",403);
  const {name,rows}=orderFile(ids.map(id=>allowed.get(id)!),data.records,data.distributors,data.account?[data.account]:data.employees);
  return new Response("\uFEFF"+csvText(rows),{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="'+name+'"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return fail("Download unavailable. Use Share or Copy CSV in the export window.",500)}
}
