import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { HealthDataProvider } from './context/HealthDataContext.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <HealthDataProvider>
        <App />
      </HealthDataProvider>
    </ErrorBoundary>
  </StrictMode>
);
