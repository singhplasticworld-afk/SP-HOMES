// Mount actual portal components; business routes served by the isolated Worker.
import React from 'react';
import {createRoot} from 'react-dom/client';
import Portal from '../app/distributor/page';
import '../app/globals.css';
createRoot(document.getElementById('root')!).render(<Portal/>);