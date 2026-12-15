# Build contract (read fully before coding)

Product: Carrier Outreach CRM for truck dispatchers. Full original spec: docs/SPEC.md.
**Next.js here is 16.5.1 (not 15): `middleware` is now `proxy.ts` (already written). Before using any Next API you are unsure of, read node_modules/next/dist/docs/. Params in pages/route handlers are Promises (`const {id} = await params`). next.config has `cacheComponents: true`: keep pages as client components ("use client") and routes dynamic; do not touch next.config.ts.**
Stack: Tailwind v4, shadcn-style components in components/ui (Base UI based), lucide-react, recharts, Prisma 6 + Neon adapter, nodemailer, papaparse.

## Storage decision (user-confirmed)
- Neon DB has exactly TWO tables: `Lead` and `Activity` (prisma/schema.prisma, do not add tables). Activity = every action on a lead (call/email/text/skip/note/stage/import/enrich/followup/agreement/offer), shared across reps.
- Everything else is browser localStorage via lib/store.ts (keys prefixed `dd:`): settings, sequences, templates, chatter, history, extras, savedFilters, columns, loadOffers, agreement, followUpsDone, lanes, recentImports, emailLog.
- SMTP creds: env vars only. "Motus" = FMCSA data (census + QCMobile), no separate API.

## Already written (import, don't rewrite; you may ask for additions by adding to your own files only)
- lib/db.ts (`db` Prisma client), lib/constants.ts (stages, scopes, dispositions, equipment, age buckets, states, tz), lib/normalize.ts (`cleanLead(input)` whitelists+normalises Lead fields; `normPhone` etc.), lib/api.ts (`handle()` wrapper for route handlers), lib/auth.ts, proxy.ts, app/api/login|logout.
- lib/types.ts (Lead, Activity, Sequence, Settings...), lib/store.ts (`useStore(key)`, `useSettings()`, `getStore/setStore`, `notifyChanged()`, `onChanged(fn)` returns unsubscribe; window event `dd:changed`), lib/presets.ts, lib/sequence.ts (flatten, dueDate, enrolPatch, advancePatch, isDueToday, renderTemplate), lib/client.ts (`api()`, `getLead`, `patchLead`, `logActivity`, `logCall`, `skipStep`, `sendLeadEmail`, `enrol`, `dialUrl`, `toQuery`).
- Ids: lead `id` is cuid. Phones are 10 digits.

## API contract (JSON, errors `{error}`; wrap with `handle()`)
- GET /api/leads?view(accounts|opportunities|closed_lost|customers)&q&ids&states&equipment&excludeEquipment&stages&status&ages&tz&tag&followUp(has|overdue|none)&disposition&excludeDisposition&noActivity(call|email|neither)&sequenceId&dueBefore&stepLabel&owner&sort&dir&page&per -> {rows,total,page,per}. Comma-separated lists. `tag=__none__` = untagged, `tz=__none__` = no timezone.
- POST /api/leads (409-free: if DOT exists return {duplicate:true, id}) ; GET/PATCH/DELETE /api/leads/[id]; PATCH body {set, inc:{callCount,connectCount,emailCount}, addTags, removeTags} (atomic increments).
- POST /api/leads/import {leads[],tag,source} -> {created,skipped,invalid,ids}; PATCH|DELETE /api/leads/bulk {ids|query(string, same as GET params), set, addTags, removeTags}; GET /api/leads/stats -> {byStage,tags:[{tag,count}],sequences:[{id,name,enrolled,due}],followUps:{open,overdue},total,due}; GET /api/leads/export (CSV, same filters).
- GET/POST /api/activity (GET ?leadId&type&from&to&limit&page -> {rows(with lead{company,ownerName}),total}); PATCH/DELETE /api/activity/[id].
- GET /api/fmcsa?dot|mc|name ; GET /api/census (carrier-list search, marks `inAccounts`) ; GET /api/census/stats ; GET /api/market/diesel ; GET|POST /api/email/test ; POST /api/email/send {to,subject,text,html?} ; POST /api/public/respond ; GET /api/cron/followups.

## Layout / routing
- Authenticated pages live in `app/(app)/...` and are wrapped by `app/(app)/layout.tsx` (shell: sidebar, topbar search, reach dock, toasts, reminders). Public pages: app/login, app/offer, app/sign.
- Shared components go in `components/<area>/...`. **Only edit files you own (listed in your brief). Never edit another agent's files; if you need something from them, use the documented contract.**
- Shared UI primitives to reuse: components/ui/* (button, dialog, input, select, popover, ...). Toasts: `import { toast } from "@/components/app/toast"` -> `toast.success(msg)`, `toast.error(msg)` (provided by the shell agent; until it lands, code against that signature).
- Theme: CSS vars in app/globals.css; dark default w/ orange accent, `.cream` class on <html> for light theme. Use semantic Tailwind tokens (bg-background, text-foreground, bg-card, border-border, text-primary, text-muted-foreground), never hard-coded colors.
- Dense tables, keyboard friendly, Esc closes modals, labelled inputs, confirm destructive actions, call `notifyChanged()` (already done inside client.ts helpers) after any mutation.

## Done criteria for every agent
`npx tsc --noEmit` shows no errors in your files. Reply in <=150 words: what you built (paths), deviations, anything missing.
