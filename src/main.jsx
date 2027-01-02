import React from 'react';
import ReactDOM from 'react-dom/client';
import SetPasswordPage from './features/access/SetPasswordPage';
import App from './App.jsx';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CrmProvider } from './context/CrmContext.jsx';
import PublicEnquiryPage from './components/public/PublicEnquiryPage.jsx';
import { stopNumberScroll } from './utils/numberScroll.js';
import './index.css';

stopNumberScroll();

// The parents' enquiry form is a public page: it needs no sign-in and none of the CRM state.
const isPublicEnquiry = window.location.pathname.replace(/\/+$/, '') === '/enquiry';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true } } });

const isPasswordLink = ['/accept-invite', '/reset-password'].includes(window.location.pathname);

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {isPasswordLink ? (
      <SetPasswordPage />
    ) : isPublicEnquiry ? (
      <PublicEnquiryPage />
    ) : (
      <QueryClientProvider client={queryClient}>
        <CrmProvider>
          <App />
        </CrmProvider>
      </QueryClientProvider>
    )}
  </React.StrictMode>
);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
