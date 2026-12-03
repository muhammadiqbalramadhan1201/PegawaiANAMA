import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

registerSW({
  immediate: true,
  onRegisterError() {
    // Silent fallback when service worker is unavailable in restricted contexts
  },
});

createRoot(document.getElementById('root')!).render(<App />);
