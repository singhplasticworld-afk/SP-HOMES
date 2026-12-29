"use client";
import {useEffect,useState} from "react";
import type {ActiveDistributor} from "../lib/distributor-auth";
export const MANUAL_PARTY="manual";
export default function ActiveDistributorPicker({value,onSelect}:{value:string;onSelect:(id:string,account?:ActiveDistributor)=>void}){
 const [accounts,setAccounts]=useState<ActiveDistributor[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[refresh,setRefresh]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  setLoading(true);setError("");
  fetch("/api/active-distributors",{cache:"no-store",signal:controller.signal}).then(async r=>{
   const d=await r.json() as {distributors?:ActiveDistributor[],error?:string};
   if(!r.ok||!Array.isArray(d.distributors))throw Error(d.error||"Unable to load active distributors.");
   setAccounts(d.distributors);
  }).catch(e=>{if(!controller.signal.aborted){setAccounts([]);setError(e.message||"Unable to load active distributors.");}}).finally(()=>{if(!controller.signal.aborted)setLoading(false)});
  return ()=>controller.abort();
 },[refresh]);
 const available=value===MANUAL_PARTY||accounts.some(a=>a.id===value);
 return <div>
  <label>Active Distributor
   <select required data-testid="active-distributor-select" value={available?value:""} onChange={e=>onSelect(e.target.value,accounts.find(a=>a.id===e.target.value))}>
    <option value="">{loading?"Loading distributors…":"Select active distributor"}</option>
    {accounts.map(a=><option key={a.id} value={a.id}>{a.firm}{a.city?" · "+a.city:""}</option>)}
    {!loading&&!error&&<option value={MANUAL_PARTY}>Other party (manual entry)</option>}
   </select>
  </label>
  <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
   <small role="status" data-testid="active-distributor-status">{loading?"Loading…":error?error:!available&&value?"Selection is no longer active. Select again.":accounts.length+" active distributor"+(accounts.length===1?"":"s")}</small>
   <button type="button" data-testid="active-distributor-refresh" className="secondary" disabled={loading} onClick={()=>setRefresh(n=>n+1)}>Refresh list</button>
  </div>
 </div>
}
