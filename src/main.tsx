import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { getState, takeLegacyPhotos } from './lib/store';
import { savePhoto } from './lib/photos';
import '@fontsource/bodoni-moda/latin-500.css';
import '@fontsource/bodoni-moda/latin-600.css';
import '@fontsource/bodoni-moda/latin-500-italic.css';
import './styles.css';

// Load data (and migrate FORM v1 data on first run) before rendering.
getState();
const legacy = takeLegacyPhotos();
if (legacy.length) Promise.all(legacy.map((p) => savePhoto(p.id, p.dataUrl))).catch((e) => console.error('Photo migration failed', e));

// Ask the browser to protect our storage from automatic eviction.
navigator.storage?.persist?.().catch(() => {});

// Theme
const applyTheme = () => {
  const t = getState().settings.theme;
  document.documentElement.dataset.theme = t === 'system' ? '' : t;
};
applyTheme();

// Offline support (production only).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
