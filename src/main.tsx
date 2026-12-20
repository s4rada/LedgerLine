import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { applyThemeMode, getThemeMode } from './lib/quickLog';
import './index.css';

// Apply saved theme before first paint so dark / AMOLED never flashes white.
applyThemeMode(getThemeMode());

createRoot(document.getElementById('root')!).render(<App />);
