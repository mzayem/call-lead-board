export type RangeKey = "today" | "week" | "lastweek" | "month" | "lastmonth" | "all" | "custom";
export const RANGES: { key: RangeKey; label: string }[] = [
  { key: "today", label: "Today" }, { key: "week", label: "This week" }, { key: "lastweek", label: "Last week" },
  { key: "month", label: "This month" }, { key: "lastmonth", label: "Last month" }, { key: "all", label: "All time" }, { key: "custom", label: "Custom" },
];
const sod = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export function rangeBounds(k: RangeKey, from?: string, to?: string): { from?: Date; to?: Date } {
  const now = new Date(), t = sod(now);
  const dow = (t.getDay() + 6) % 7; // Monday start
  const ws = new Date(t); ws.setDate(t.getDate() - dow);
  switch (k) {
    case "today": return { from: t, to: new Date(t.getTime() + 864e5 - 1) };
    case "week": return { from: ws, to: new Date(ws.getTime() + 7 * 864e5 - 1) };
    case "lastweek": { const s = new Date(ws); s.setDate(s.getDate() - 7); return { from: s, to: new Date(ws.getTime() - 1) }; }
    case "month": return { from: new Date(t.getFullYear(), t.getMonth(), 1), to: new Date(t.getFullYear(), t.getMonth() + 1, 1, 0, 0, 0, -1) };
    case "lastmonth": return { from: new Date(t.getFullYear(), t.getMonth() - 1, 1), to: new Date(t.getFullYear(), t.getMonth(), 1, 0, 0, 0, -1) };
    case "custom": return { from: from ? new Date(from + "T00:00:00") : undefined, to: to ? new Date(to + "T23:59:59.999") : undefined };
    default: return {};
  }
}
