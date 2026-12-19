import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/instrument-sans/wght.css';
import '@fontsource-variable/jetbrains-mono/wght.css';
import '@fontsource-variable/literata/wght.css';
import './theme/tokens.css';
import './styles/base.css';
import './ui/ui.css';
import { App } from './app/App';
import { openPaths } from './documents/actions';
import { clearDrafts, flushDrafts, stopDrafts } from './documents/drafts';
import { dialogQueue } from './files/fs';

// Hooks for the end-to-end tests (e2e/run_e2e.py), which drive the real desktop app.
(window as unknown as { __floworaE2E: unknown }).__floworaE2E = {
  dialogs: dialogQueue,
  openPaths,
  flushDrafts,
  /** Stops draft keeping and removes every draft, so the next load starts empty. */
  resetSession: async () => {
    stopDrafts();
    await clearDrafts();
  },
};

if (import.meta.env.DEV) {
  // A handle for poking at state from the dev tools console.
  void import('./state/store').then(({ useStore }) => {
    (window as unknown as { __flowora: unknown }).__flowora = { store: useStore };
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
