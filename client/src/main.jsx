if (localStorage.getItem('fs_theme') === 'dark') document.documentElement.classList.add('dark');
import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import './index.css';
createRoot(document.getElementById('root')).render(<BrowserRouter><App /></BrowserRouter>);

// Installable app + push: the service worker only runs in the production build
if ('serviceWorker' in navigator && import.meta.env.PROD) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
