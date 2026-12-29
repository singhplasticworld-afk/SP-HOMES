// Real operations page and shared layer, with actual Worker/D1 APIs; no replaced saves or callbacks.
import React from 'react';
import {createRoot} from 'react-dom/client';
import Operations from '../app/operations-client';
import SearchableSelectLayer from '../app/searchable-select-layer';
import '../app/globals.css';
createRoot(document.getElementById('root')!).render(<><Operations/><SearchableSelectLayer/></>);