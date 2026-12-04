import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import IdentityProvider from './auth/IdentityProvider';
import { CurrentUserProvider } from './auth/CurrentUserProvider';
import ErrorBoundary from './components/app/ErrorBoundary';
import { isApiError } from './api';
import './index.css';

function shouldRetry(failureCount, error) {
  if (isApiError(error) && error.status >= 400 && error.status < 500) return false;
  return failureCount < 2;
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { refetchOnWindowFocus: false, retry: shouldRetry },
    mutations: { retry: false },
  },
});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <IdentityProvider>
            <CurrentUserProvider>
              <App />
            </CurrentUserProvider>
          </IdentityProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
