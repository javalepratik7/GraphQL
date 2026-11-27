// src/context/AuthContext.jsx
// Who is logged in, for the whole app. Components read it with useAuth().
//
//   startup  token in localStorage? → GetMe (network-only) → me, or null if the
//            token expired/was revoked (then we drop the stale token)
//   login    LOGIN mutation → save token → write `me` → resetStore()
//   logout   remove token → resetStore()
//
// Why empty the cache on BOTH login and logout (GraphQL.md §10.5): the cache holds
// data fetched AS SOMEONE. After a logout it still contains the previous user's
// email, their drafts and their likedByMe flags. The next person at this browser
// must not see them, not even for a moment from cache-first.
//
// clearStore() vs resetStore(), measured in step 7 (notes/step07.md):
//   clearStore()  empties the cache AND detaches every mounted useQuery from it.
//                 Writing `me` afterwards reached nobody: the header stayed
//                 "Log in", ProtectedRoute bounced back to /login, and a mounted
//                 feed kept showing the old user's ♥ flags.
//   resetStore()  = clearStore() + refetch every ACTIVE query with the new token,
//                 which reconnects them. One extra request per mounted query.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApolloClient, useQuery } from '@apollo/client/react';
import { GET_ME } from '../graphql/queries.js';
import { LOGIN, SIGNUP } from '../graphql/mutations.js';
import { getToken, removeToken, saveToken } from '../services/tokenStorage.js';
import { AuthContext } from './authContext.js';
import { setAppEventHandler } from '../services/appEvents.js';
import { useToast } from '../hooks/useToast.js';

export function AuthProvider({ children }) {
  const client = useApolloClient();
  const [token, setToken] = useState(getToken);

  // Restore the session on startup. network-only: the server must confirm the
  // token is still valid (it might have expired since the last visit); after that
  // first answer, later reads come from the cache (cache-first).
  const { data, loading, error } = useQuery(GET_ME, {
    fetchPolicy: 'network-only',
    nextFetchPolicy: 'cache-first',
  });
  const user = data?.me ?? null;

  // A stored token the server didn't accept (me = null: expired, revoked, user
  // deleted) is useless: delete it from localStorage (an external system, so an
  // effect is the right place). The token we EXPOSE is derived below instead.
  useEffect(() => {
    if (data && data.me === null) removeToken();
  }, [data]);

  const startSession = useCallback(
    async ({ token: newToken, user: newUser }) => {
      saveToken(newToken); // from now on SetContextLink sends it with every request
      setToken(newToken);
      // Nothing cached as "anonymous" may survive (likedByMe, drafts, hidden emails):
      // empty the cache and refetch the active queries (GetMe…) as the new user.
      await client.resetStore();
      // GetMe was just refetched; writing `me` from the login response anyway makes
      // the cache match what the server told us, even if that refetch raced.
      client.writeQuery({ query: GET_ME, data: { me: newUser } });
      return newUser;
    },
    [client]
  );

  const login = useCallback(
    async (email, password) => {
      const { data: result } = await client.mutate({ mutation: LOGIN, variables: { email, password } });
      return startSession(result.login);
    },
    [client, startSession]
  );

  const signup = useCallback(
    async (input) => {
      const { data: result } = await client.mutate({ mutation: SIGNUP, variables: { input } });
      return startSession(result.signup);
    },
    [client, startSession]
  );

  const logout = useCallback(async () => {
    removeToken(); // nothing to tell the server: a JWT is stateless (notes/step06.md)
    setToken(null);
    // Forget everything fetched as this user; mounted pages refetch as anonymous,
    // so a profile showing my drafts loses them immediately.
    await client.resetStore();
  }, [client]);

  // The ErrorLink saw UNAUTHENTICATED on a normal operation: our token stopped
  // working (expired, signed with an old secret, user deleted). Log out and send
  // the user to /login, remembering the page to come back to.
  const navigate = useNavigate();
  const toast = useToast();
  const handlingExpiry = useRef(false);
  useEffect(
    () =>
      setAppEventHandler('unauthenticated', () => {
        if (handlingExpiry.current) return; // several operations may fail at once
        handlingExpiry.current = true;
        const from = { pathname: window.location.pathname, search: window.location.search };
        // Defer: resetting the store while the failing operation is still being
        // delivered would abort other in-flight queries with "store reset" errors.
        setTimeout(async () => {
          await logout().catch(() => {});
          toast.show('Your session has expired. Please log in again.', 'error');
          navigate('/login', { state: { from } });
          handlingExpiry.current = false;
        }, 0);
      }),
    [logout, navigate, toast]
  );

  const value = useMemo(
    () => ({
      user,
      token: user ? token : null, // no valid session → no token, whatever localStorage held
      // true only while we don't know yet whether a stored token is valid
      initializing: loading && !data,
      error,
      login,
      signup,
      logout,
    }),
    [user, token, loading, data, error, login, signup, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
