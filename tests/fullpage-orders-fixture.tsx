// Actual page components: no replaced saves, auth, fetches, or order callbacks.
import React from 'react';
import {createRoot} from 'react-dom/client';
import Distributor from '../app/sales-order/page';
import Company from '../app/company-field-sales/page';
import Secondary from '../app/field-sales/page';
import Operations from '../app/operations-client';
import '../app/globals.css';
const Page=location.pathname==='/sales-order'?Distributor:location.pathname==='/company-field-sales'?Company:location.pathname==='/field-sales'?Secondary:Operations;
createRoot(document.getElementById('root')!).render(<Page/>);