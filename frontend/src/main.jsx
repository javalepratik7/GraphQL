// src/main.jsx: providers, outermost first:
//   ApolloProvider  the client (cache + links) for every useQuery/useMutation
//   AuthProvider    who is logged in (it runs GetMe, so it needs Apollo above it)
//   BrowserRouter   URLs ↔ pages
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ApolloProvider } from '@apollo/client/react'; // Apollo Client 4: React APIs live in /react
import { client } from './services/apolloClient.js';
import { AuthProvider } from './context/AuthContext.jsx';
import App from './App.jsx';
import './index.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ApolloProvider client={client}>
      <AuthProvider>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </AuthProvider>
    </ApolloProvider>
  </StrictMode>
);
