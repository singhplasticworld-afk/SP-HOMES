// Real components and hooks against disposable Worker/D1, no response mocks.
import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import DiscountManagement from '../app/admin/discount-management/discount-management';
import DistributorOrderEditor from '../app/distributor-order-editor';
import {useCatalogueOffers} from '../app/use-catalogue-offers';
import {usePrimaryQuote} from '../app/use-primary-quote';
import {blankOrderGroup,orderDraft,type DraftGroup} from '../lib/order-draft';
import '../app/globals.css';
function Catalogue(){
 const [data,setData]=useState<any>(null),[entry,setEntry]=useState(blankOrderGroup),[groups,setGroups]=useState<DraftGroup[]>([]);
 useEffect(()=>{fetch('/api/distributor-order?distributorId=TEST_A').then(r=>r.json()).then(setData)},[]);
 const products=data?.products||[],version=data?.pricingVersion||'',offers=useCatalogueOffers(version,'TEST_A');
 const lines=orderDraft(entry.code?[...groups.filter(g=>g.id!==entry.id),entry]:groups,products).lines.map(l=>({...l,pcs:Number(l.qty)*products.find((p:any)=>p.code===l.code).pack}));
 const quote=usePrimaryQuote(version,'TEST_A',lines);
 return <main><div data-testid="fixture-offer-count">{offers.offers.length}</div><DistributorOrderEditor products={products} groups={groups} entry={entry} onGroups={setGroups} onEntry={setEntry} loading={!data} error={offers.error} retry={()=>{}} catalogueOffers={offers.offers} preview={quote.quote}/></main>;
}
function Fixture(){useEffect(()=>{(window as any).__VINEXT_HYDRATED_AT=Date.now()},[]);return location.pathname==='/review/catalogue'?<Catalogue/>:<DiscountManagement/>}
createRoot(document.getElementById('root')!).render(<Fixture/>);