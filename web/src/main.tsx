import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { ControlCenterProvider } from './components/app/control-center.js';
import { Shell } from './components/app/shell.js';
import './i18n/index.js';
import './index.css';
import { ActionCenter } from './pages/actions.js';
import { DeliveryDetails } from './pages/delivery.js';
import { Overview } from './pages/overview.js';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ControlCenterProvider>
      <BrowserRouter>
        <Shell>
          <Routes>
            <Route path="/" element={<Overview />} />
            <Route path="/deliveries" element={<Overview key="registry" registry />} />
            <Route path="/deliveries/:id" element={<DeliveryDetails />} />
            <Route path="/actions" element={<ActionCenter />} />
            <Route path="/actions/:actionId" element={<ActionCenter />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Shell>
      </BrowserRouter>
    </ControlCenterProvider>
  </StrictMode>,
);
