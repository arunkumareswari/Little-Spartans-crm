import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CrmProvider } from './context/CrmContext.jsx';
import PublicEnquiryPage from './components/public/PublicEnquiryPage.jsx';
import './index.css';

// The parents' enquiry form is a public page: it needs no sign-in and none of the CRM state.
const isPublicEnquiry = window.location.pathname.replace(/\/+$/, '') === '/enquiry';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true } } });

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {isPublicEnquiry ? (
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
