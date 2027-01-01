// Actual login and portal pages, with genuine full-document navigation between them.
import React from 'react';
import {createRoot} from 'react-dom/client';
import SalesOrder from '../app/sales-order/page';
import Portal from '../app/distributor/page';
import '../app/globals.css';
const Page=location.pathname==='/distributor'?Portal:SalesOrder;
createRoot(document.getElementById('root')!).render(<Page/>);