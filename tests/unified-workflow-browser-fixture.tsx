// Real React components; stock saves use real disposable worker. Order callback only inspects draft payload.
import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import StockTakingReport from '../app/stock-taking-report';
import DistributorOrderEditor from '../app/distributor-order-editor';
import {CompanyOrderProducts} from '../app/company-order-editor';
import SecondaryOrderProducts from '../app/secondary-order-products';
import {blankOrderGroup,orderDraft,type DraftProduct} from '../lib/order-draft';
import {newCompanyOrderGroup,companyOrderDraft} from '../lib/company-order-draft';
import {newSecondaryGroup,secondaryOrderDraft} from '../lib/secondary-order-draft';
import type {State,Entry} from '../lib/operations';
import '../app/globals.css';
const mode=new URLSearchParams(location.search).get('mode')||'stock';
function Fixture(){
 const [current,setCurrent]=useState<{state:State;revision:number}>(),[error,setError]=useState('');const latest=useRef(current);latest.current=current;
 useEffect(()=>{fetch('/api/state').then(r=>r.json() as Promise<{state:State;revision:number}>).then(setCurrent).catch(e=>setError(String(e)))},[]);
 async function save(action:Entry){const r=await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...action,revision:latest.current!.revision})});const d=await r.json() as {state:State;revision:number;error?:string};if(!r.ok)throw Error(d.error);setCurrent(d);}
 return <div className="distBody">{error&&<p data-testid="fixture-error">{error}</p>}{current?mode==='stock'?<StockTakingReport state={current.state} save={save}/>:<Orders products={current.state.products.map(p=>({code:p.code,name:p.name,pack:p.pack,colors:p.colors,dealerRate:p.dealerRate}))}/>:<p>Loading</p>}</div>;
}
function Orders({products}:{products:DraftProduct[]}){
 const make=mode==='company'?newCompanyOrderGroup:mode==='secondary'?newSecondaryGroup:blankOrderGroup;
 const [groups,setGroups]=useState<any[]>([]),[entry,setEntry]=useState<any>(make),[busy,setBusy]=useState(false),[payload,setPayload]=useState('');
 const draft=mode==='company'?companyOrderDraft(groups,products,'2',10):mode==='secondary'?secondaryOrderDraft(groups,products):orderDraft(groups,products);
 const submit=(e:React.FormEvent)=>{e.preventDefault();if(entry.code||draft.error)return;setPayload(JSON.stringify(draft));};
 const inner=<form onSubmit={submit}><button type="button" data-testid="fixture-busy" onClick={()=>setBusy(v=>!v)}>Toggle busy</button>{mode==='company'?<CompanyOrderProducts products={products} groups={groups} entry={entry} onEntry={setEntry} onGroups={setGroups} orderDiscount="2" cap={10} busy={busy} notice="" onNotice={()=>{}}/>:mode==='secondary'?<SecondaryOrderProducts products={products} groups={groups} entry={entry} onEntry={setEntry} onGroups={setGroups} busy={busy}/>:<DistributorOrderEditor products={products} groups={groups} entry={entry} onEntry={setEntry} onGroups={setGroups} busy={busy} loading={false} error="" retry={()=>{}} prefix={mode==='admin'?'admin-order':'distributor-order'}/>}<div className="modalActions"><button type="button" className="secondary">Cancel</button><button data-testid="fixture-submit" type="submit" className="primary" disabled={busy||!!entry.code||!!draft.error}>Save Complete Order</button></div><output data-testid="fixture-payload">{payload}</output></form>;
 return mode==='admin'?<div className="modalBackdrop"><section className="modal order-modal">{inner}</section></div>:inner;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);