// Actual Operations and DiscountManagement pages; real Worker API calls, no business mocks.
import React,{useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import Operations from '../app/operations-client';
import DiscountManagement from '../app/admin/discount-management/discount-management';
import SearchableSelectLayer from '../app/searchable-select-layer';
import '../app/globals.css';
function Fixture(){useEffect(()=>{(window as any).__VINEXT_HYDRATED_AT=Date.now()},[]);return <>{location.pathname==='/admin/discount-management'?<DiscountManagement/>:<Operations/>}<SearchableSelectLayer/></>}
createRoot(document.getElementById('root')!).render(<Fixture/>);