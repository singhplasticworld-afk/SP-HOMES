// Actual application screens against a disposable Worker. No response mocks.
import React from 'react';
import {createRoot} from 'react-dom/client';
import PrimarySalesClient from '../app/admin/primary-sales/primary-sales-client';
import DiscountManagement from '../app/admin/discount-management/discount-management';
import DistributorOrder from '../app/sales-order/page';
import '../app/globals.css';
createRoot(document.getElementById('root')!).render(location.pathname==='/sales-order'?<DistributorOrder/>:location.pathname.includes('discount-management')?<DiscountManagement/>:<PrimarySalesClient/>);