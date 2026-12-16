import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './ui/styles.css';
import { App } from './ui/App';
import { RemindLayer } from './plan/RemindUI';
import { Loader } from './ui/Loader';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <RemindLayer />
    <Loader />
  </StrictMode>,
);
