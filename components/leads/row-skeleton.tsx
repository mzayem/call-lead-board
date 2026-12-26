import { Skeleton } from "@/components/ui/skeleton";

/** Placeholder rows while a table loads for the first time. */
export function RowSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading leads" className="space-y-2 p-2">
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-11 w-full rounded-field" />)}
    </div>
  );
}
