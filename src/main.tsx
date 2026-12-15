import { createRoot } from 'react-dom/client';
import App from './App';
import { setupPwa } from './pwa';
import './ui/styles.css';

createRoot(document.getElementById('root')!).render(<App />);
setupPwa();
