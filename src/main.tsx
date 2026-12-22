import { createRoot } from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './ui/Recovery';
import { setupPwa } from './pwa';
import './ui/styles.css';

createRoot(document.getElementById('root')!).render(<ErrorBoundary><App /></ErrorBoundary>);
setupPwa();
