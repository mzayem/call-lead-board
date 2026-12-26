"use client";
import { useApiData } from "./use-api-data";
import { toQuery } from "@/lib/client";
import { endOfDay, startOfDay } from "@/lib/sequence";
import type { Lead } from "@/lib/types";

/** The first due lead of a sequence not yet called or emailed today, and how many are left. */
export function useNextLead(seqId: string | null) {
  const url = seqId
    ? `/api/leads?${toQuery({ sequenceId: seqId, dueBefore: endOfDay(new Date()).toISOString(), notWorkedSince: startOfDay(new Date()).toISOString(), sort: "nextDueAt", dir: "asc", per: 1 })}`
    : null;
  const { data, error, reload } = useApiData<{ rows: Lead[]; total: number }>(url);
  return { lead: data?.rows[0] ?? null, left: data?.total ?? 0, loading: !!seqId && !data && !error, error, reload };
}
