"use client";
import {useEffect,useRef,useState} from "react";
import {ChevronUp} from "lucide-react";
import styles from "./mapping-drop-up.module.css";

type Choice={value:string,label:string};
export default function MappingDropUp({testId,label,value,options,onChange,placeholder="Select an option",disabled=false,allowClear=false}:{testId:string,label:string,value:string,options:Choice[],onChange:(value:string)=>void,placeholder?:string,disabled?:boolean,allowClear?:boolean}){
 const [open,setOpen]=useState(false),[query,setQuery]=useState(""),root=useRef<HTMLDivElement>(null),panel=useRef<HTMLDivElement>(null),search=useRef<HTMLInputElement>(null);
 const visible=options.filter(x=>x.label.toLowerCase().includes(query.trim().toLowerCase()));
 const chosen=options.find(x=>x.value===value);
 const select=(id:string)=>{onChange(id);search.current?.blur();setOpen(false);setQuery("")};
 useEffect(()=>{if(!open)return;const frame=requestAnimationFrame(()=>panel.current?.scrollIntoView({block:"center",behavior:"smooth"}));const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node)){setOpen(false);setQuery("")}};const keys=(e:KeyboardEvent)=>{if(e.key==="Escape"){setOpen(false);setQuery("")}};document.addEventListener("pointerdown",outside);document.addEventListener("keydown",keys);return()=>{cancelAnimationFrame(frame);document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",keys)}},[open]);
 useEffect(()=>{if(!open)return;const adjust=()=>panel.current?.scrollIntoView({block:"nearest",behavior:"smooth"});window.visualViewport?.addEventListener("resize",adjust);return()=>window.visualViewport?.removeEventListener("resize",adjust)},[open]);
 return <div className={styles.picker} ref={root} data-testid={`${testId}-picker`}><span className={styles.label} id={`${testId}-label`}>{label}</span>
  {open&&<div className={styles.dropup} ref={panel} data-testid={`${testId}-options`}>
   <div className={styles.list} role="listbox" id={`${testId}-listbox`} aria-label={`${label} options`}>{allowClear&&<button type="button" role="option" aria-selected={!value} data-testid={`${testId}-option-clear`} onClick={()=>select("")}>No preference</button>}{visible.length?visible.map(x=><button key={x.value} type="button" role="option" aria-selected={value===x.value} data-testid={`${testId}-option-${x.value}`} onClick={()=>select(x.value)}>{x.label}{value===x.value&&<span>Selected</span>}</button>):<p className={styles.empty} data-testid={`${testId}-no-results`}>No matching choices</p>}</div>
   <input ref={search} type="search" role="combobox" aria-controls={`${testId}-listbox`} aria-expanded="true" inputMode="search" autoComplete="off" autoCorrect="off" spellCheck={false} aria-label={`Search ${label}`} data-testid={`${testId}-search`} placeholder="Type name or code" value={query} onChange={e=>setQuery(e.target.value)}/>
  </div>}
  <button type="button" className={styles.trigger} data-testid={testId} data-value={value} aria-labelledby={`${testId}-label`} aria-haspopup="listbox" aria-expanded={open} disabled={disabled} onClick={()=>{if(open){setOpen(false);setQuery("")}else{(document.activeElement as HTMLElement)?.blur();setOpen(true)}}}><span>{chosen?.label||placeholder}</span><ChevronUp size={18} aria-hidden="true" className={open?"":styles.down}/></button>
 </div>;
}