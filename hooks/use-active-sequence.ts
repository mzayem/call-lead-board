"use client";
import { useSettings, useStore } from "@/lib/store";

/**
 * The sequence being called from: the one chosen in this browser, else the first.
 * The choice is not on the account, so a new browser or phone has none yet.
 */
export function useActiveSequenceId(): string | null {
  const [{ activeSequenceId }] = useSettings();
  const [sequences] = useStore("sequences");
  return sequences.some((s) => s.id === activeSequenceId) ? activeSequenceId : (sequences[0]?.id ?? null);
}
