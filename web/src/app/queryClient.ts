import { QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiError } from '../lib/api';
import { currentUserKey } from '../features/auth/api';

export function createQueryClient(): QueryClient {
  const client: QueryClient = new QueryClient({
    // If any request says the session is gone, drop the cached user so guards send them to /login.
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (error instanceof ApiError && error.isUnauthenticated && query.queryKey[0] !== currentUserKey[0]) {
          client.setQueryData(currentUserKey, null);
        }
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => !(error instanceof ApiError && error.status < 500) && failureCount < 2,
      },
    },
  });
  return client;
}
