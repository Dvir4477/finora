import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createStore, memoryBackend, TABLES } from '@finora/data';
import { dexieBackend } from '@finora/data/dexie';
import { SettingsProvider } from './app/settings.tsx';
import { DataProvider } from './app/data.tsx';
import { App } from './app/App.tsx';
import { CloudProvider } from './cloud/CloudProvider.tsx';
import { registerSW } from 'virtual:pwa-register';
import { setUpdateReady } from './lib/pwa.ts';
import './styles.css';

// Ask the browser to keep IndexedDB data instead of evicting it (iOS Safari risk, see KNOWN_ISSUES.md).
void navigator.storage?.persist?.();

// IndexedDB is missing in a few private-browsing modes; then data lives in memory for this visit only.
const backend = typeof indexedDB !== 'undefined' ? dexieBackend() : memoryBackend();
const store = createStore(backend);

/** Signing out with "remove from this device", or handing the device to another account. */
async function wipeLocal() {
  for (const t of TABLES) await backend.replaceAll(t, []);
  await store.init();
  store.notifyExternalChange();
}

// A new version is downloaded in the background and applied when the user taps "Update".
const updateSW = registerSW({
  onNeedRefresh() { setUpdateReady(() => { void updateSW(true); }); },
  onRegisteredSW(_url, reg) { if (reg) setInterval(() => { void reg.update(); }, 60 * 60 * 1000); }, // check hourly
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SettingsProvider>
      <DataProvider store={store}>
        <CloudProvider store={store} backend={backend} wipeLocal={wipeLocal}>
          <App />
        </CloudProvider>
      </DataProvider>
    </SettingsProvider>
  </StrictMode>,
);
