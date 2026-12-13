import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "@/lib/errors";

interface QueryState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
}

/**
 * Small data-fetching hook. `fetcher` is kept in a ref; pass a stable `key`
 * that changes whenever the query inputs change.
 */
export function useQuery<T>(
  fetcher: () => Promise<T>,
  key: string,
): QueryState<T> & { reload: () => void } {
  const [state, setState] = useState<QueryState<T>>({
    data: null,
    loading: true,
    error: null,
  });
  const [nonce, setNonce] = useState(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    setState((current) => ({
      data: current.data,
      loading: true,
      error: null,
    }));

    fetcherRef
      .current()
      .then((data) => {
        if (aliveRef.current) setState({ data, loading: false, error: null });
      })
      .catch((error) => {
        if (aliveRef.current) {
          setState((current) => ({
            data: current.data,
            loading: false,
            error: errorMessage(error),
          }));
        }
      });

    return () => {
      aliveRef.current = false;
    };
  }, [key, nonce]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);

  return { ...state, reload };
}
