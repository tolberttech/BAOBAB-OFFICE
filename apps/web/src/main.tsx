import { inFrame } from './storage.ts';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { loadLanguage } from './i18n.ts';
import './install.ts';
import './styles.css';
import { startApp } from './shell.ts';
import { watchKeyboard } from './keyboard.ts';
import { applyTheme } from './theme.ts';

applyTheme(); watchKeyboard();
// The app comes after its language, because some of its words are looked up as soon as it loads.
void loadLanguage().then(async () => { const { App } = await import('./App.tsx'); createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>); if (!inFrame) startApp(); });
