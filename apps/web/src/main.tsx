import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { SettingsProvider } from './app/settings.tsx';
import { App } from './app/App.tsx';
import './styles.css';

// Ask the browser to keep IndexedDB data instead of evicting it (iOS Safari risk, see KNOWN_ISSUES.md).
void navigator.storage?.persist?.();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SettingsProvider>
      <App />
    </SettingsProvider>
  </StrictMode>,
);
