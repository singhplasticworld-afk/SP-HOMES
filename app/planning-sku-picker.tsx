"use client";
import {useState} from "react";
import type {Entry} from "../lib/operations";
export default function PlanningSkuPicker({products,value,onChange,prefix}:{products:Entry[];value:string;onChange:(code:string)=>void;prefix:string}){
 const [search,setSearch]=useState("");
 const matches=products.filter(p=>p.code===value||`${p.code} ${p.name}`.toLowerCase().includes(search.trim().toLowerCase()));
 return <div className="erp-field-pair"><label>Search product<input data-testid={`${prefix}-search`} value={search} placeholder="SKU or product name" onChange={e=>setSearch(e.target.value)}/></label><label>Select SKU<select data-testid={`${prefix}-sku`} value={value} onChange={e=>onChange(e.target.value)}><option value="">Choose product</option>{matches.map(p=><option key={p.code} value={p.code}>{p.code} · {p.name}</option>)}</select></label></div>;
}