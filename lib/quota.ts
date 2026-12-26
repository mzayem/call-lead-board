import { db } from "./db";

/** Self-imposed daily caps. Neither FMCSA source publishes a daily number, so these are ours to choose. */
export type QuotaKind = "carriers" | "motus";
export const QUOTA_DEFAULTS: Record<QuotaKind, number> = {
  carriers: 500,
  motus: 200,
};
export const QUOTA_MAX = 100_000;
export const QUOTA_TIME_ZONE = "America/New_York";

const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: QUOTA_TIME_ZONE }).format(
    new Date(),
  ); // YYYY-MM-DD
const limitKey = (k: QuotaKind) => `limit:${k}`;
const usedKey = (k: QuotaKind) => `used:${k}:${today()}`;

export type Usage = { limit: number; used: number; remaining: number };

export async function getUsage(kind: QuotaKind): Promise<Usage> {
  const rows = await db.quota.findMany({
    where: { key: { in: [limitKey(kind), usedKey(kind)] } },
  });
  const limit =
    rows.find((r) => r.key === limitKey(kind))?.value ?? QUOTA_DEFAULTS[kind];
  const used = rows.find((r) => r.key === usedKey(kind))?.value ?? 0;
  return { limit, used, remaining: Math.max(limit - used, 0) };
}

export async function getAllUsage() {
  const [carriers, motus] = await Promise.all([
    getUsage("carriers"),
    getUsage("motus"),
  ]);
  return { carriers, motus, day: today(), timeZone: QUOTA_TIME_ZONE };
}

export async function setLimit(kind: QuotaKind, value: number) {
  const v = Math.min(Math.max(Math.floor(value), 0), QUOTA_MAX);
  await db.quota.upsert({
    where: { key: limitKey(kind) },
    create: { key: limitKey(kind), value: v },
    update: { value: v },
  });
}

/** Add up to `n` to today's usage, never past the limit. Returns how many were granted (0..n). */
export async function consume(kind: QuotaKind, n: number): Promise<number> {
  if (n <= 0) return 0;
  const key = usedKey(kind);
  // FOR UPDATE makes concurrent requests take turns, so the cap cannot be overshot.
  const take = () => db.$queryRaw<{ granted: number }[]>`
    UPDATE "Quota" q SET value = GREATEST(q.value, LEAST(q.value + ${n}::int,
      COALESCE((SELECT value FROM "Quota" WHERE key = ${limitKey(kind)}), ${QUOTA_DEFAULTS[kind]}::int)))
    FROM (SELECT value AS before FROM "Quota" WHERE key = ${key} FOR UPDATE) o
    WHERE q.key = ${key}
    RETURNING q.value - o.before AS granted`;
  let rows = await take(); // one command; only the first use of the day needs the row created
  if (!rows.length) {
    await db.quota.createMany({
      data: [{ key, value: 0 }],
      skipDuplicates: true,
    });
    rows = await take();
  }
  return Number(rows[0]?.granted ?? 0);
}

export const limitMessage = (kind: QuotaKind) =>
  `Daily ${kind === "motus" ? "Motus check" : "carrier fetch"} limit reached. It resets at midnight US Eastern; you can change it in Settings > Fetch usage.`;
