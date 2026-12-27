// React test host; all data/save calls go to actual worker routes in disposable D1.
import React,{useEffect,useState,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import SimpleStockTaking from '../app/stock-taking-simple';
import type {State,Entry} from '../lib/operations';
function Fixture(){
 const [current,setCurrent]=useState<{state:State;revision:number}>(),[error,setError]=useState('');
 const latest=useRef(current);latest.current=current;
 useEffect(()=>{fetch('/api/state').then(r=>r.json() as Promise<{state:State;revision:number}>).then(setCurrent).catch(e=>setError(String(e)))},[]);
 async function save(action:Entry){const r=await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...action,revision:latest.current!.revision})});const d=await r.json() as {state:State;revision:number;error?:string};if(!r.ok)throw Error(d.error);setCurrent(d);}
 return <main style={{maxWidth:1200,margin:'auto',padding:16}}>{error&&<p data-testid="fixture-error">{error}</p>}{current?<SimpleStockTaking state={current.state} save={save}/>:<p>Loading fixture</p>}</main>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);