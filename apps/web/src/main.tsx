import { SessionPanel } from './auth/SessionPanel.js';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Application root is missing');

createRoot(root).render(
  <StrictMode>{window.location.pathname === '/auth' ? <SessionPanel /> : <App />}</StrictMode>,
);
