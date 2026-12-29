"use client";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {flushSync} from "react-dom";
import {Search,X} from "lucide-react";
import {matchingChoices,type SearchChoice} from "../lib/select-search";
import styles from "./searchable-select.module.css";

type Choice=SearchChoice;
type Active={target:HTMLSelectElement;title:string;choices:Choice[];current:string;required:boolean;hasEmpty:boolean};
function titleOf(select:HTMLSelectElement){
 const label=select.labels?.[0];
 const direct=label?[...label.childNodes].filter(node=>node.nodeType===Node.TEXT_NODE).map(node=>node.textContent?.trim()).filter(Boolean).join(" "):"";
 return (select.getAttribute("aria-label")||direct||label?.textContent?.replace(select.textContent||"","").trim()||select.title||"Select an option").replace(/\s+/g," ").slice(0,100);
}
function optionsOf(select:HTMLSelectElement):Choice[]{return [...select.options].filter(option=>option.value!=="").map(option=>({value:option.value,label:option.label||option.textContent?.trim()||option.value,disabled:option.disabled||(option.parentElement instanceof HTMLOptGroupElement&&option.parentElement.disabled)}));}

export default function SearchableSelectLayer(){
 const [active,setActive]=useState<Active|null>(null),[query,setQuery]=useState(""),[highlight,setHighlight]=useState(0),[viewport,setViewport]=useState({top:0,height:0});
 const input=useRef<HTMLInputElement>(null),dialog=useRef<HTMLElement>(null),trigger=useRef<HTMLSelectElement|null>(null),list=useRef<HTMLDivElement>(null),highlighted=useRef<HTMLButtonElement>(null);
 const close=()=>{setActive(null);setQuery("");if(window.matchMedia("(pointer:fine)").matches&&trigger.current?.isConnected)trigger.current.focus({preventScroll:true});};
 const dialogKeys=(event:React.KeyboardEvent<HTMLElement>)=>{if(event.key==="Escape"){event.preventDefault();close();return;}if(event.key!=="Tab")return;
  const items=[...event.currentTarget.querySelectorAll<HTMLElement>("button:not([disabled]),input:not([disabled])")],first=items[0],last=items[items.length-1];
  if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus()}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}
 };
 const choose=(value:string)=>{if(!active)return;const select=active.target,option=[...select.options].find(item=>item.value===value&&!item.disabled&&!(item.parentElement instanceof HTMLOptGroupElement&&item.parentElement.disabled));
  if(!select.isConnected||select.disabled||!option){close();return;}
  const setter=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value")?.set;
  setter?.call(select,value);
  select.dispatchEvent(new Event("change",{bubbles:true}));
  close();
 };
 useEffect(()=>{
  const open=(select:HTMLSelectElement,initial="")=>{trigger.current=select;flushSync(()=>{setActive({target:select,title:titleOf(select),choices:optionsOf(select),current:select.value,required:select.required,hasEmpty:[...select.options].some(o=>o.value==="")});setQuery(initial);setHighlight(0);});if(!window.matchMedia("(pointer: coarse)").matches||initial)input.current?.focus({preventScroll:true});else dialog.current?.focus({preventScroll:true});};
  const eligible=(target:EventTarget|null)=>target instanceof Element?target.closest("select:not([multiple])"):null;
  const click=(event:MouseEvent)=>{const select=eligible(event.target);if(!(select instanceof HTMLSelectElement)||select.matches(":disabled")||select.size>1)return;event.preventDefault();event.stopImmediatePropagation();open(select);};
  const keyboard=(event:KeyboardEvent)=>{const select=eligible(event.target);if(!(select instanceof HTMLSelectElement)||select.matches(":disabled")||select.size>1||event.altKey||event.ctrlKey||event.metaKey)return;
   const typed=event.key.length===1&&!event.key.match(/\s/)?event.key:"";
   if(!typed&&!(["Enter"," ","ArrowDown","ArrowUp"].includes(event.key)))return;
   event.preventDefault();event.stopImmediatePropagation();open(select,typed);
  };
  document.addEventListener("click",click,true);document.addEventListener("keydown",keyboard,true);
  return()=>{document.removeEventListener("click",click,true);document.removeEventListener("keydown",keyboard,true)};
 },[]);
 const target=active?.target;
 useEffect(()=>{if(!target)return;const view=window.visualViewport;
  const update=()=>setViewport({top:view?.offsetTop||0,height:view?.height||window.innerHeight});update();
  view?.addEventListener("resize",update);view?.addEventListener("scroll",update);
  const nav=()=>close();window.addEventListener("sp-before-page-change",nav);
  const observer=new MutationObserver(()=>{if(!target.isConnected){close();return;}setActive(old=>old?.target===target?{...old,choices:optionsOf(target)}:old)});
  observer.observe(target,{childList:true,subtree:true,attributes:true,attributeFilter:["disabled","label","value"]});
  return()=>{view?.removeEventListener("resize",update);view?.removeEventListener("scroll",update);window.removeEventListener("sp-before-page-change",nav);observer.disconnect()};
 },[target]);
 const all=matchingChoices(active?.choices||[],query),ordered=!query&&active?.current?[...all.filter(choice=>choice.value===active.current),...all.filter(choice=>choice.value!==active.current)]:all,visible=ordered.slice(0,120);
 const activeChoiceValue=visible[highlight]?.value;
 const optionId=(index:number)=>`searchable-select-result-${index}`;
 useLayoutEffect(()=>{const container=list.current,item=highlighted.current;if(!container||!item)return;
  const box=container.getBoundingClientRect(),row=item.getBoundingClientRect(),top=box.top+container.clientTop,bottom=top+container.clientHeight,padding=3;
  if(row.top<top+padding)container.scrollTop-=Math.ceil(top+padding-row.top);
  else if(row.bottom>bottom-padding)container.scrollTop+=Math.ceil(row.bottom-(bottom-padding));
 },[highlight,query,target,activeChoiceValue,viewport.height]);
 if(!active)return null;
 return <div className={styles.backdrop} data-testid="searchable-select-backdrop" style={viewport.height?{top:viewport.top,height:viewport.height}:undefined} onMouseDown={e=>{if(e.target===e.currentTarget)close()}} onTouchEnd={e=>{if(e.target===e.currentTarget)close()}}><section ref={dialog} tabIndex={-1} className={styles.sheet} role="dialog" aria-modal="true" aria-label={active.title} data-testid="searchable-select-dialog" onKeyDown={dialogKeys}><div className={styles.heading}><div><h2 data-testid="searchable-select-title">{active.title}</h2><p>Type a name or code to find your choice.</p></div><button type="button" className={styles.close} aria-label="Close selection" data-testid="searchable-select-close" onClick={close}><X size={21}/></button></div>
  <div className={styles.search}><Search size={20}/><input ref={input} type="search" role="combobox" aria-autocomplete="list" aria-expanded="true" aria-haspopup="listbox" aria-controls="searchable-select-results-list" aria-activedescendant={visible[highlight]?optionId(highlight):undefined} inputMode="search" autoComplete="off" autoCorrect="off" spellCheck={false} aria-label={`Search ${active.title} by name or code`} data-testid="searchable-select-input" placeholder="Type name or code" value={query} onChange={e=>{setQuery(e.target.value);setHighlight(0)}} onKeyDown={e=>{if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();setHighlight(x=>Math.max(0,Math.min(visible.length-1,x+(e.key==="ArrowDown"?1:-1))))}else if(e.key==="Enter"){e.preventDefault();if(visible[highlight])choose(visible[highlight].value)}}}/></div>
  <p className={styles.count} data-testid="searchable-select-count">{all.length?`${all.length} match${all.length===1?"":"es"}${all.length>120?" · showing first 120; keep typing to narrow":""}`:"No matching options"}</p>
  <div ref={list} id="searchable-select-results-list" className={styles.list} role="listbox" aria-label={`${active.title} results`} data-testid="searchable-select-results">{!active.required&&active.hasEmpty&&<button type="button" role="option" aria-selected={!active.current&&visible.length===0} className={styles.option} data-testid="searchable-select-clear" onClick={()=>choose("")}>Clear selection</button>}{visible.map((choice,i)=><button ref={i===highlight?highlighted:undefined} id={optionId(i)} key={choice.value+"-"+i} type="button" role="option" aria-selected={i===highlight} data-current={choice.value===active.current} className={`${styles.option} ${i===highlight?styles.highlight:""}`} data-testid={`searchable-select-option-${i}`} onMouseEnter={()=>setHighlight(i)} onClick={()=>choose(choice.value)}>{choice.label}{choice.value===active.current&&<span>Selected</span>}</button>)}</div>
 </section></div>;
}