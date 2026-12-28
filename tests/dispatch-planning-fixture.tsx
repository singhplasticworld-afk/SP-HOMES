// Actual page components, unmodified fetch/save/auth; isolated host proxies real Worker routes.
import React from 'react';
import {createRoot} from 'react-dom/client';
import Operations from '../app/operations-client';
import Staff from '../app/staff/page';
import SearchableSelectLayer from '../app/searchable-select-layer';
import '../app/globals.css';
const Page=location.pathname==='/staff'?Staff:Operations;
createRoot(document.getElementById('root')!).render(<><Page/><SearchableSelectLayer/></>);