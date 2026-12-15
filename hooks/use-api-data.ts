"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { onChanged } from "@/lib/store";

/** Fetch JSON from url (null = skip); refetches on 'dd:changed'. */
export function useApiData<T = any>(url: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const urlRef = useRef(url);
  urlRef.current = url;
  const load = useCallback(async () => {
    const u = urlRef.current; if (!u) return;
    setLoading(true);
    try { const d = await api<T>(u); if (urlRef.current === u) setData(d); } catch { /* ignore */ }
    setLoading(false);
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); return onChanged(load); }, [url, load, ...deps]);
  return { data, loading, reload: load };
}
