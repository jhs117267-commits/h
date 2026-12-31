import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { OverlayApp } from './overlay/OverlayApp';
import './index.css';

const isOverlayRoute =
  window.location.hash === '#/overlay' || window.location.hash === '#overlay';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isOverlayRoute ? <OverlayApp /> : <App />}
  </React.StrictMode>
);
