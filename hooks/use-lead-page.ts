"use client";
import { useEffect, useState } from "react";
import { toast } from "@/components/app/toast";
import { api } from "@/lib/client";
import { cached, keep } from "@/lib/page-cache";
import type { Lead } from "@/lib/types";

type Page = { rows: Lead[]; total: number };
const EMPTY: Page = { rows: [], total: 0 };

/**
 * One page of a lead table (url null = not ready yet). A page seen before shows at once while it
 * refreshes, and the next page is fetched ahead so Next does not wait. `rev` refetches.
 */
export function useLeadPage(url: string | null, rev: number, nextUrl: (total: number) => string | null) {
  const [data, setData] = useState<Page>(() => cached<Page>(url) ?? EMPTY);
  const [shownUrl, setShownUrl] = useState(url);
  if (shownUrl !== url) {
    setShownUrl(url);
    const hit = cached<Page>(url);
    if (hit) setData(hit);
  }
  // loading until the latest request (url + refetch counter) has finished
  const request = `${url}#${rev}`;
  const [done, setDone] = useState("");
  const loading = !!url && done !== request;
  const ahead = nextUrl(data.total);

  useEffect(() => {
    if (!url) return;
    let alive = true;
    api<Page>(url)
      .then((r) => {
        keep(url, r);
        if (alive) setData(r);
      })
      .catch((e: Error) => toast.error(e.message))
      .finally(() => alive && setDone(request));
    return () => {
      alive = false;
    };
  }, [url, request]);

  useEffect(() => {
    if (loading || !ahead) return;
    api<Page>(ahead).then((r) => keep(ahead, r), () => {});
  }, [loading, ahead]);

  const setRows = (fn: (rows: Lead[]) => Lead[]) => setData((d) => ({ ...d, rows: fn(d.rows) }));
  // dim the rows only when they belong to another page or filter
  const stale = loading && !cached<Page>(url);
  return { ...data, loading, stale, setRows };
}
