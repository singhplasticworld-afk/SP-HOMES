// Actual new React components against real isolated Worker APIs; no response mocks.
import React from 'react';
import {createRoot} from 'react-dom/client';
import PrimarySalesClient from '../app/admin/primary-sales/primary-sales-client';
import MyPrimaryOrders from '../app/my-primary-orders/page';
import '../app/globals.css';
createRoot(document.getElementById('root')!).render(location.pathname==='/my-primary-orders'?<MyPrimaryOrders/>:<PrimarySalesClient/>);