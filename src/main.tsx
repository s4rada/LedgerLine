import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { applyThemeMode, getThemeMode } from './lib/quickLog';
import './index.css';

// Apply saved theme before first paint so dark / AMOLED never flashes white.
applyThemeMode(getThemeMode());

registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(<App />);
