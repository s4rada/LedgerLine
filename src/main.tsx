import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { applyThemeMode, getThemeMode } from './lib/quickLog';
import './index.css';

// Apply saved theme before first paint so dark / AMOLED never flashes white.
applyThemeMode(getThemeMode());

if (import.meta.env.PROD) {
  registerSW({ immediate: true });
} else if ('serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((registrations) => {
      for (const registration of registrations) {
        const scriptUrl =
          registration.active?.scriptURL ??
          registration.waiting?.scriptURL ??
          registration.installing?.scriptURL ??
          '';
        if (scriptUrl.includes('dev-sw.js') || scriptUrl.endsWith('/sw.js')) {
          void registration.unregister();
        }
      }
    })
    .catch(() => {});
}

createRoot(document.getElementById('root')!).render(<App />);
