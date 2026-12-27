"use client";
import {useEffect} from "react";

// Labels every table cell with its column heading so tables can show as cards on phones.
function labelTables(root:HTMLElement){
 root.querySelectorAll<HTMLTableElement>(".tablewrap table").forEach(table=>{
  if(table.closest(".process-block,.material-plan-table"))return;
  const heads:string[]=[];
  table.querySelectorAll("thead tr:first-child th").forEach(th=>{const span=Number(th.getAttribute("colspan")||1);for(let i=0;i<span;i++)heads.push(th.textContent?.trim()||"")});
  if(!heads.length)return;
  table.parentElement?.classList.add("cardTable");
  table.querySelectorAll("tbody tr").forEach(tr=>{
   let col=0;
   Array.from(tr.children).forEach(cell=>{
    const span=Number(cell.getAttribute("colspan")||1);
    const label=span>1?"":heads[col]||"";
    if(cell.getAttribute("data-label")!==label)cell.setAttribute("data-label",label);
    col+=span;
   });
  });
 });
}

export function usePhoneCards(selector:string){
 useEffect(()=>{
  const root=document.querySelector<HTMLElement>(selector);
  if(!root)return;
  labelTables(root);
  const observer=new MutationObserver(()=>labelTables(root));
  observer.observe(root,{childList:true,subtree:true});
  return ()=>observer.disconnect();
 },[selector]);
}
