import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createStore, memoryBackend } from '@finora/data';
import { dexieBackend } from '@finora/data/dexie';
import { SettingsProvider } from './app/settings.tsx';
import { DataProvider } from './app/data.tsx';
import { App } from './app/App.tsx';
import './styles.css';

// Ask the browser to keep IndexedDB data instead of evicting it (iOS Safari risk, see KNOWN_ISSUES.md).
void navigator.storage?.persist?.();

// IndexedDB is missing in a few private-browsing modes; then data lives in memory for this visit only.
const store = createStore(typeof indexedDB !== 'undefined' ? dexieBackend() : memoryBackend());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SettingsProvider>
      <DataProvider store={store}>
        <App />
      </DataProvider>
    </SettingsProvider>
  </StrictMode>,
);
