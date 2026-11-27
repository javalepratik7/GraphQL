// src/main.jsx: providers, outermost first:
//   ApolloProvider  the client (cache + links) for every useQuery/useMutation
//   BrowserRouter   URLs ↔ pages (AuthProvider navigates to /login on expiry)
//   ToastProvider   notifications (network errors from the ErrorLink, session expiry)
//   AuthProvider    who is logged in (runs GetMe, so it needs Apollo above it)
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ApolloProvider } from '@apollo/client/react'; // Apollo Client 4: React APIs live in /react
import { client } from './services/apolloClient.js';
import { AuthProvider } from './context/AuthContext.jsx';
import { ToastProvider } from './components/Toast.jsx';
import App from './App.jsx';
import './index.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ApolloProvider client={client}>
      <BrowserRouter>
        <ToastProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </ApolloProvider>
  </StrictMode>
);
