"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { onChanged } from "@/lib/store";

/** Fetch JSON from url (null = skip); refetches on 'dd:changed'. */
export function useApiData<T = unknown>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const urlRef = useRef(url);
  useLayoutEffect(() => {
    urlRef.current = url;
  }, [url]);
  const load = useCallback(() => {
    const u = urlRef.current;
    if (!u) return;
    api<T>(u)
      .then((d) => {
        if (urlRef.current === u) {
          setData(d);
          setError("");
        }
      })
      .catch((e: Error) => {
        // callers that don't show errors just keep the last data
        if (urlRef.current === u) setError(e.message);
      });
  }, []);
  useEffect(() => {
    load();
    return onChanged(load);
  }, [url, load]);
  return { data, error, reload: load };
}
