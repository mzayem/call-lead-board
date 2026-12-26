"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  useSettings,
  exportAll,
  importAll,
  clearAll,
  usageKB,
  useStore,
  smtpReady,
  smtpFrom,
} from "@/lib/store";
import { api, emailsSentToday, resyncDueDates } from "@/lib/client";
import { STATE_NAMES, TZ_IANA } from "@/lib/constants";
import { SelectField } from "@/components/app/select-field";
import { toast } from "@/components/app/toast";
import { confirmDialog } from "@/components/app/lead-bits";
import { Section, Row, Seg, Check } from "./bits";
import { RichSignature } from "./rich-signature";
import type { Settings } from "@/lib/types";

type Up = <K extends keyof Settings>(k: K, v: Settings[K]) => void;
function useUp(): [Settings, Up] {
  const [s, set] = useSettings();
  return [s, (k, v) => set((p) => ({ ...p, [k]: v }))];
}
const num = (v: string) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const numOrNull = (v: string) => (v.trim() === "" ? null : num(v));

export function ProfileSection() {
  const [s, up] = useUp();
  return (
    <Section id="profile" title="Profile">
      <Row
        label="Your name"
        hint="Used for {{dispatcher}} and 'Dialed by'"
        htmlFor="p-name"
      >
        <Input
          id="p-name"
          value={s.userName}
          onChange={(e) => up("userName", e.target.value)}
        />
      </Row>
      <Row label="Company" htmlFor="p-co">
        <Input
          id="p-co"
          value={s.company}
          onChange={(e) => up("company", e.target.value)}
        />
      </Row>
      <Row label="Punch line" htmlFor="p-pl">
        <Input
          id="p-pl"
          value={s.punchLine}
          onChange={(e) => up("punchLine", e.target.value)}
        />
      </Row>
      <Row
        label="Callback phone"
        hint="Used as {{myPhone}} in email templates"
        htmlFor="p-cb"
      >
        <Input
          id="p-cb"
          inputMode="tel"
          placeholder="(214) 506-0853"
          value={s.callbackPhone}
          onChange={(e) => up("callbackPhone", e.target.value)}
        />
      </Row>
      <Row label="Commission rate %" htmlFor="p-cr">
        <Input
          id="p-cr"
          type="number"
          className="w-28"
          value={s.commissionRate}
          onChange={(e) => up("commissionRate", num(e.target.value))}
        />
      </Row>
    </Section>
  );
}
export function AppearanceSection() {
  const [s, up] = useUp();
  return (
    <Section id="appearance" title="Appearance">
      <Row label="Theme">
        <Seg
          label="Theme"
          value={s.theme}
          onChange={(v) => up("theme", v)}
          options={[
            { v: "dark", l: "Dark" },
            { v: "cream", l: "Cream" },
          ]}
        />
      </Row>
    </Section>
  );
}
export function TimezoneSection() {
  const [s, up] = useUp();
  const zones = ["auto", ...Object.values(TZ_IANA)];
  return (
    <Section id="timezone" title="Time zone">
      <Row label="Your time zone" htmlFor="tz">
        <SelectField
          id="tz"
          value={s.timezone}
          onChange={(v) => up("timezone", v)}
          options={zones.map((z) => ({
            value: z,
            label:
              z === "auto"
                ? `Auto (${Intl.DateTimeFormat().resolvedOptions().timeZone})`
                : z,
          }))}
        />
      </Row>
    </Section>
  );
}
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const iso = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
/** nth (1-based) weekday of a month; n = -1 for the last one. */
function nthDow(y: number, m: number, dow: number, n: number) {
  if (n > 0) {
    const first = new Date(y, m - 1, 1).getDay();
    return 1 + ((dow - first + 7) % 7) + (n - 1) * 7;
  }
  const last = new Date(y, m, 0);
  return last.getDate() - ((last.getDay() - dow + 7) % 7);
}
const usHolidays = (y: number) => [
  { date: iso(y, 1, 1), name: "New Year's Day" },
  { date: iso(y, 1, nthDow(y, 1, 1, 3)), name: "Martin Luther King Jr. Day" },
  { date: iso(y, 2, nthDow(y, 2, 1, 3)), name: "Presidents' Day" },
  { date: iso(y, 5, nthDow(y, 5, 1, -1)), name: "Memorial Day" },
  { date: iso(y, 6, 19), name: "Juneteenth" },
  { date: iso(y, 7, 4), name: "Independence Day" },
  { date: iso(y, 9, nthDow(y, 9, 1, 1)), name: "Labor Day" },
  { date: iso(y, 10, nthDow(y, 10, 1, 2)), name: "Columbus Day" },
  { date: iso(y, 11, 11), name: "Veterans Day" },
  { date: iso(y, 11, nthDow(y, 11, 4, 4)), name: "Thanksgiving" },
  { date: iso(y, 12, 25), name: "Christmas Day" },
];
export function CalendarSection() {
  const [s, up] = useUp();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [name, setName] = useState("");
  const year = new Date().getFullYear();
  const holidays = [...(s.holidays ?? [])].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const today = new Date().toISOString().slice(0, 10);
  const calKey = JSON.stringify([s.workDays, holidays.map((h) => h.date)]);
  const lastKey = useRef(calKey);
  // Re-date running leads shortly after the calendar changes, so Day N always means the Nth counting day.
  useEffect(() => {
    if (lastKey.current === calKey) return;
    lastKey.current = calKey;
    const t = setTimeout(() => {
      const progress = toast.loading("Re-dating running leads…");
      resyncDueDates()
        .then((n) => {
          if (n)
            progress.success(
              `${n} running lead${n === 1 ? "" : "s"} re-dated for the new calendar`,
            );
          else progress.dismiss();
        })
        .catch((e) => progress.error((e as Error).message));
    }, 800);
    return () => clearTimeout(t);
  }, [calKey]);
  const toggleDay = (d: number) => {
    const has = s.workDays.includes(d);
    if (has && s.workDays.length === 1)
      return toast.error("Keep at least one working day");
    up(
      "workDays",
      has ? s.workDays.filter((x) => x !== d) : [...s.workDays, d].sort(),
    );
  };
  const addDays = (list: { date: string; name?: string }[]) => {
    const have = new Set(holidays.map((h) => h.date));
    const fresh = list.filter((h) => !have.has(h.date));
    if (fresh.length) up("holidays", [...holidays, ...fresh]);
    return fresh.length;
  };
  function addRange() {
    if (!from) return toast.error("Pick a date");
    const end = to && to >= from ? to : from;
    const out: { date: string; name?: string }[] = [];
    const d = new Date(from + "T00:00:00");
    for (
      let n = 0;
      n < 366 && iso(d.getFullYear(), d.getMonth() + 1, d.getDate()) <= end;
      n++, d.setDate(d.getDate() + 1)
    )
      out.push({
        date: iso(d.getFullYear(), d.getMonth() + 1, d.getDate()),
        name: name.trim() || undefined,
      });
    addDays(out);
    setFrom("");
    setTo("");
    setName("");
  }
  return (
    <Section id="calendar" title="Calendar & days off">
      <p className="text-xs text-muted-foreground">
        Only working days that are not holidays count as a sequence day. A lead
        added on Friday (Day 1) is on Day 2 on Monday. Running leads are
        re-dated automatically when you change this. A sequence can opt out with
        &quot;Count every day&quot;.
      </p>
      <Row label="Working days">
        <div className="flex flex-wrap gap-3">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <Check
              key={d}
              label={DOW[d]}
              checked={s.workDays.includes(d)}
              onChange={() => toggleDay(d)}
            />
          ))}
        </div>
      </Row>
      <Row
        label="Add day(s) off"
        hint="Leave the end date empty for a single day"
      >
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs">
            From
            <Input
              type="date"
              className="mt-1 w-40"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label className="text-xs">
            To (optional)
            <Input
              type="date"
              className="mt-1 w-40"
              value={to}
              min={from}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
          <label className="text-xs">
            Name
            <Input
              className="mt-1 w-44"
              placeholder="e.g. Vacation"
              maxLength={200}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <Button size="sm" onClick={addRange}>
            Add
          </Button>
        </div>
      </Row>
      <Row label="US holidays" hint="Adds the federal holidays for a year">
        <div className="flex flex-wrap gap-2">
          {[year, year + 1].map((y) => (
            <Button
              key={y}
              size="sm"
              variant="outline"
              onClick={() => {
                const n = addDays(usHolidays(y));
                toast.success(
                  n
                    ? `Added ${n} holidays for ${y}`
                    : `${y} holidays already added`,
                );
              }}
            >
              Add {y}
            </Button>
          ))}
        </div>
      </Row>
      <Row
        label="Days off"
        hint={holidays.length ? `${holidays.length} total` : undefined}
      >
        {holidays.length === 0 ? (
          <p className="text-sm text-muted-foreground">None yet.</p>
        ) : (
          <ul className="max-h-64 space-y-1 overflow-auto pr-1">
            {holidays.map((h) => (
              <li
                key={h.date}
                className={`flex items-center gap-2 text-sm ${h.date < today ? "opacity-50" : ""}`}
              >
                <span className="w-40 tabular-nums">
                  {new Date(h.date + "T00:00:00").toLocaleDateString("en-US", {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </span>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">
                  {h.name}
                </span>
                <Button
                  size="xs"
                  variant="ghost"
                  aria-label={`Remove ${h.date}`}
                  onClick={() =>
                    up(
                      "holidays",
                      holidays.filter((x) => x.date !== h.date),
                    )
                  }
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Row>
    </Section>
  );
}
export function DialerSection() {
  const [s, up] = useUp();
  return (
    <Section id="dialer" title="Dialer">
      <Row label="Dial with">
        <Seg
          label="Dialer"
          value={s.dialer}
          onChange={(v) => up("dialer", v)}
          options={[
            { v: "copy", l: "Copy number" },
            { v: "tel", l: "tel: link" },
            { v: "gvoice", l: "Google Voice" },
            { v: "custom", l: "Custom URL" },
          ]}
        />
      </Row>
      {s.dialer === "custom" && (
        <Row
          label="URL template"
          hint="Use {phone} (10 digits)"
          htmlFor="d-url"
        >
          <Input
            id="d-url"
            value={s.dialerTemplate}
            onChange={(e) => up("dialerTemplate", e.target.value)}
          />
        </Row>
      )}
      <Row label="Auto-dial next">
        <Check
          label="Open the next lead after saving a call"
          checked={s.autoDialNext}
          onChange={(v) => up("autoDialNext", v)}
        />
      </Row>
      <Row label="Daily call cap" htmlFor="d-cap">
        <Input
          id="d-cap"
          type="number"
          className="w-28"
          value={s.dailyCallCap}
          onChange={(e) => up("dailyCallCap", num(e.target.value))}
        />
      </Row>
    </Section>
  );
}
export function MailSection() {
  const [s, up] = useUp();
  const [smtp, setSmtp] = useStore("smtp");
  const set = (p: Partial<typeof smtp>) => setSmtp((c) => ({ ...c, ...p }));
  const ready = smtpReady(smtp);
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent] = useState(emailsSentToday);
  async function test(withTo: boolean) {
    setBusy(true);
    const t = toast.loading(
      withTo ? `Sending test to ${to}…` : "Testing connection…",
    );
    try {
      const r = await api<{
        ok: boolean;
        sent: boolean;
        saved?: boolean;
        saveError?: string | null;
        sentFolder?: string | null;
      }>("/api/email/test", { method: "POST", json: withTo ? { to } : {} });
      if (r.saved === false)
        t.error(`Test sent, but not saved to Sent: ${r.saveError}`);
      else
        t.success(
          (r.sent ? `Test sent to ${to}` : "SMTP connection OK") +
            (r.sentFolder ? ` · IMAP OK, copies go to "${r.sentFolder}"` : ""),
        );
    } catch (e) {
      t.error((e as Error).message);
    }
    setBusy(false);
  }
  return (
    <Section id="mail" title="Mail">
      <Row label="SMTP status">
        <p className="text-sm">
          {ready ? (
            <>
              Ready. From <b>{smtpFrom(smtp)}</b>
            </>
          ) : (
            <span className="text-destructive">
              Not set up. Enter host, username and password below.
            </span>
          )}
        </p>
        <p className="text-xs text-muted-foreground">
          Saved to your account, so it works on any device you sign in on. The
          password is stored encrypted, is never shown again, and is left out of
          exports.
        </p>
        <Button
          size="sm"
          variant="outline"
          disabled={busy || !ready}
          onClick={() => test(false)}
        >
          Test connection
        </Button>
      </Row>
      <Row label="SMTP host" htmlFor="m-host">
        <Input
          id="m-host"
          placeholder="smtp.hostinger.com"
          value={smtp.host}
          onChange={(e) => set({ host: e.target.value })}
        />
      </Row>
      <Row label="Port" hint="465 (SSL) or 587 (STARTTLS)">
        <Seg
          label="Port"
          value={String(smtp.port)}
          onChange={(v) => set({ port: Number(v), secure: v === "465" })}
          options={["465", "587", "2525", "25"].map((v) => ({ v, l: v }))}
        />
      </Row>
      <Row label="Username" htmlFor="m-user">
        <Input
          id="m-user"
          autoComplete="off"
          placeholder="you@yourdomain.com"
          value={smtp.user}
          onChange={(e) => set({ user: e.target.value })}
        />
      </Row>
      <Row label="Password" htmlFor="m-pass">
        <Input
          id="m-pass"
          type="password"
          autoComplete="new-password"
          placeholder={smtp.passSet ? "Saved. Type to replace" : ""}
          value={smtp.pass}
          onChange={(e) => set({ pass: e.target.value })}
        />
      </Row>
      <Row
        label="From"
        hint="Optional. Defaults to the username"
        htmlFor="m-from"
      >
        <Input
          id="m-from"
          placeholder="Your Name <you@yourdomain.com>"
          value={smtp.from}
          onChange={(e) => set({ from: e.target.value })}
        />
      </Row>
      <Row
        label="IMAP host"
        hint="Optional. Keeps a copy of every email in your Sent folder"
        htmlFor="m-imap"
      >
        <div className="flex gap-2">
          <Input
            id="m-imap"
            placeholder="imap.hostinger.com"
            value={smtp.imapHost ?? ""}
            onChange={(e) => set({ imapHost: e.target.value })}
          />
          <Button
            size="sm"
            variant="outline"
            type="button"
            onClick={() =>
              set({ imapHost: smtp.host.replace(/^smtp\./i, "imap.") })
            }
          >
            Use {smtp.host.replace(/^smtp\./i, "imap.") || "imap.…"}
          </Button>
        </div>
      </Row>
      <Row label="IMAP port" hint="993 (SSL) is standard">
        <Seg
          label="IMAP port"
          value={String(smtp.imapPort ?? 993)}
          onChange={(v) => set({ imapPort: Number(v) })}
          options={["993", "143"].map((v) => ({ v, l: v }))}
        />
      </Row>
      <Row label="Send test to" htmlFor="m-to">
        <div className="flex gap-2">
          <Input
            id="m-to"
            type="email"
            placeholder="you@example.com"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
          <Button
            size="sm"
            disabled={busy || !to || !ready}
            onClick={() => test(true)}
          >
            Send
          </Button>
        </div>
      </Row>
      <Row
        label="Daily email cap"
        hint="Warm-up: ramp 10 to 100 per day over a few weeks"
        htmlFor="m-cap"
      >
        <Input
          id="m-cap"
          type="number"
          className="w-28"
          value={s.dailyEmailCap}
          onChange={(e) => up("dailyEmailCap", num(e.target.value))}
        />
        <p className="text-xs text-muted-foreground">
          Sent today: {sent} / {s.dailyEmailCap}
        </p>
      </Row>
      <Row label="Seconds between bulk sends" htmlFor="m-sp">
        <Input
          id="m-sp"
          type="number"
          className="w-28"
          value={s.sendSpacingSec}
          onChange={(e) => up("sendSpacingSec", num(e.target.value))}
        />
      </Row>
      <Row
        label="Signature"
        hint="Rich text. Appended after a -- line"
        htmlFor="m-sig"
      >
        <RichSignature
          html={s.signatureHtml ?? ""}
          onChange={(h, t) => {
            up("signatureHtml", h);
            up("signature", t);
          }}
        />
      </Row>
      <Row label="Deliverability checklist">
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
          <li>SPF, DKIM and DMARC records set for your sending domain</li>
          <li>Warm up slowly; stay under your daily cap</li>
          <li>Plain text, no tracking pixels, few links</li>
          <li>Honour unsubscribes and bounces quickly</li>
        </ul>
      </Row>
    </Section>
  );
}
export function FollowUpsSection() {
  const [s, up] = useUp();
  // only rendered in the browser: the app layout shows nothing until settings load
  const [perm, setPerm] = useState<string>(() =>
    typeof Notification !== "undefined" ? Notification.permission : "unsupported",
  );
  return (
    <Section id="followups" title="Follow-ups">
      <Row label="Remind me (minutes before)" htmlFor="f-min">
        <Input
          id="f-min"
          type="number"
          className="w-28"
          value={s.remindMinutes}
          onChange={(e) => up("remindMinutes", num(e.target.value))}
        />
      </Row>
      <Row label="Desktop notifications">
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={perm === "granted" || perm === "unsupported"}
            onClick={async () =>
              setPerm(await Notification.requestPermission())
            }
          >
            {perm === "granted" ? "Enabled" : "Enable"}
          </Button>
          <span className="text-sm text-muted-foreground">
            Permission: {perm}
          </span>
        </div>
      </Row>
    </Section>
  );
}
export function FindLeadsSection() {
  const [s, up] = useUp();
  return (
    <Section id="findleads" title="Find leads">
      <Row label="After import">
        <Check
          label="Ask to add imported leads to a sequence"
          checked={s.askSequenceAfterImport}
          onChange={(v) => up("askSequenceAfterImport", v)}
        />
      </Row>
    </Section>
  );
}
export function ResearchSection() {
  const [s, up] = useUp();
  const links = s.researchLinks;
  const set = (i: number, k: "label" | "url", v: string) =>
    up(
      "researchLinks",
      links.map((l, j) => (j === i ? { ...l, [k]: v } : l)),
    );
  return (
    <Section id="research" title="Research links">
      <p className="text-xs text-muted-foreground">
        Templates can use {"{dot}"} {"{mc}"} {"{company}"}
      </p>
      {links.map((l, i) => (
        <div key={i} className="flex gap-2">
          <Input
            aria-label="Label"
            className="w-32"
            value={l.label}
            onChange={(e) => set(i, "label", e.target.value)}
          />
          <Input
            aria-label="URL template"
            value={l.url}
            onChange={(e) => set(i, "url", e.target.value)}
          />
          <Button
            size="sm"
            variant="destructive"
            onClick={() =>
              up(
                "researchLinks",
                links.filter((_, j) => j !== i),
              )
            }
          >
            Remove
          </Button>
        </div>
      ))}
      <Button
        size="sm"
        variant="outline"
        onClick={() =>
          up("researchLinks", [...links, { label: "New", url: "https://" }])
        }
      >
        Add link
      </Button>
    </Section>
  );
}
export function MarketSection() {
  const [s, up] = useUp();
  const r = s.spotRates;
  const setR = (k: "van" | "reefer" | "flatbed", v: string) =>
    up("spotRates", {
      ...r,
      [k]: numOrNull(v),
      asOf: new Date().toISOString().slice(0, 10),
    });
  return (
    <Section id="market" title="Market">
      <Row
        label="Spot rates ($/mi)"
        hint={r.asOf ? `As of ${r.asOf}` : undefined}
      >
        <div className="flex flex-wrap gap-2">
          {(["van", "reefer", "flatbed"] as const).map((k) => (
            <label key={k} className="text-sm capitalize">
              {k}
              <Input
                type="number"
                step="0.01"
                className="mt-1 w-24"
                value={r[k] ?? ""}
                onChange={(e) => setR(k, e.target.value)}
              />
            </label>
          ))}
        </div>
      </Row>
      <Row
        label="Manual diesel $/gal"
        hint="Used when no EIA key"
        htmlFor="mk-d"
      >
        <Input
          id="mk-d"
          type="number"
          step="0.01"
          className="w-28"
          value={s.manualDiesel ?? ""}
          onChange={(e) => up("manualDiesel", numOrNull(e.target.value))}
        />
      </Row>
      <Row
        label="Loads per truck by state"
        hint="Higher = easier to deliver into"
      >
        <div className="grid max-h-72 grid-cols-2 gap-x-4 gap-y-1 overflow-auto sm:grid-cols-3">
          {Object.entries(STATE_NAMES).map(([st, name]) => (
            <label key={st} className="flex items-center gap-2 text-sm">
              <span className="w-24 truncate" title={name}>
                {st} {name}
              </span>
              <Input
                type="number"
                step="0.1"
                className="h-7 w-20"
                aria-label={`${name} loads per truck`}
                value={s.loadsPerTruck[st] ?? ""}
                onChange={(e) => {
                  const lp = { ...s.loadsPerTruck };
                  const v = numOrNull(e.target.value);
                  if (v == null) delete lp[st];
                  else lp[st] = v;
                  up("loadsPerTruck", lp);
                }}
              />
            </label>
          ))}
        </div>
      </Row>
    </Section>
  );
}
const fetchLeadCount = () =>
  api<{ total: number }>("/api/leads/stats").then((r) => r.total);

export function DataSection() {
  const [kb, setKb] = useState(usageKB);
  const [dbCount, setDbCount] = useState<number | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  const [,] = useStore("emailLog");
  const refresh = () => {
    setKb(usageKB());
    fetchLeadCount()
      .then(setDbCount)
      .catch(() => {});
  };
  useEffect(() => {
    fetchLeadCount()
      .then(setDbCount)
      .catch(() => {});
  }, []);
  function exp() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(exportAll(), null, 2)], {
        type: "application/json",
      }),
    );
    a.download = `dispatch-desk-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  }
  async function imp(f: File) {
    try {
      const o = JSON.parse(await f.text());
      if (typeof o !== "object" || !o) throw new Error();
      if (await importAll(o)) toast.success("Imported");
      else toast.error("Imported, but your account settings are not saved yet");
      refresh();
    } catch {
      toast.error("Not a valid export file");
    }
  }
  async function clear() {
    if (
      await confirmDialog(
        "Clear the preferences, templates, sequences and other data saved in this browser? Your profile, days off and mail settings stay in your account, and leads are kept.",
      )
    ) {
      clearAll();
      toast.success("Local data cleared");
      refresh();
    }
  }
  async function delAll() {
    if (
      !(await confirmDialog(
        `Permanently delete ALL ${dbCount ?? ""} leads and their activity from the database?`,
      ))
    )
      return;
    const t = toast.loading("Deleting all leads…");
    try {
      await api("/api/leads/bulk", { method: "DELETE", json: { all: true } });
      t.success("All leads deleted");
      setTyped("");
      refresh();
      window.dispatchEvent(new Event("dd:changed"));
    } catch (e) {
      t.error((e as Error).message);
    }
  }
  return (
    <Section id="data" title="Data">
      <Row label="Backup">
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={exp}>
            Export JSON
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => file.current?.click()}
          >
            Import JSON
          </Button>
          <Input
            ref={file}
            type="file"
            accept="application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) imp(f);
              e.target.value = "";
            }}
          />
          <Button size="sm" variant="destructive" onClick={clear}>
            Clear local data
          </Button>
        </div>
      </Row>
      <Row label="Usage">
        <p className="text-sm text-muted-foreground">
          Local storage: {kb} KB · Leads in database: {dbCount ?? "..."}
        </p>
      </Row>
      <Row label="Delete all leads" hint='Type "DELETE" to enable'>
        <div className="flex gap-2">
          <Input
            aria-label="Type DELETE"
            className="w-32"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
          <Button
            size="sm"
            variant="destructive"
            disabled={typed !== "DELETE"}
            onClick={delAll}
          >
            Delete all leads
          </Button>
        </div>
      </Row>
    </Section>
  );
}
type UsageInfo = {
  carriers: { limit: number; used: number };
  motus: { limit: number; used: number };
  day: string;
};
export function UsageSection() {
  const [u, setU] = useState<UsageInfo | null>(null);
  const [draft, setDraft] = useState({ carriers: "", motus: "" });
  const [busy, setBusy] = useState(false);
  const show = (j: UsageInfo) => {
    setU(j);
    setDraft({
      carriers: String(j.carriers.limit),
      motus: String(j.motus.limit),
    });
  };
  useEffect(() => {
    api<UsageInfo>("/api/usage")
      .then(show)
      .catch((e) => toast.error((e as Error).message));
  }, []);
  async function save() {
    setBusy(true);
    try {
      show(
        await api<UsageInfo>("/api/usage", {
          method: "PUT",
          json: { carriers: num(draft.carriers), motus: num(draft.motus) },
        }),
      );
      toast.success("Limits saved");
    } catch (e) {
      toast.error((e as Error).message);
    }
    setBusy(false);
  }
  return (
    <Section id="usage" title="Fetch usage">
      {(
        [
          ["carriers", "Carriers per day"],
          ["motus", "Motus checks per day"],
        ] as const
      ).map(([k, label]) => (
        <Row key={k} label={label} htmlFor={`u-${k}`}>
          <Input
            id={`u-${k}`}
            type="number"
            min={0}
            className="w-28"
            value={draft[k]}
            onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))}
          />
          {u && (
            <>
              <Progress
                value={
                  u[k].limit
                    ? Math.min(100, (u[k].used / u[k].limit) * 100)
                    : 100
                }
              />
              <p className="text-xs text-muted-foreground">
                {u[k].used.toLocaleString()} of {u[k].limit.toLocaleString()}{" "}
                used today ({u.day})
              </p>
            </>
          )}
        </Row>
      ))}
      <Row label="Shared by everyone" hint="Resets at midnight US Eastern">
        <Button size="sm" disabled={busy || !u} onClick={save}>
          Save limits
        </Button>
      </Row>
    </Section>
  );
}
export function InstallSection() {
  return (
    <Section id="install" title="Install as app">
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        <li>
          Chrome / Edge desktop: click the install icon in the address bar, or
          menu, Install Dispatch Desk.
        </li>
        <li>iPhone / iPad: Share, then Add to Home Screen.</li>
        <li>Android: menu, Add to Home screen.</li>
      </ul>
    </Section>
  );
}
export function AboutSection() {
  return (
    <Section id="about" title="About">
      <p className="text-sm text-muted-foreground">
        Dispatch Desk v0.1.0. Carrier outreach CRM for truck dispatchers. Leads, activity, your profile, days off and mail settings live in the database; other preferences and templates live in this browser.
      </p>
    </Section>
  );
}

export const SETTINGS_SECTIONS: {
  id: string;
  title: string;
  keywords: string;
  C: () => React.ReactElement;
}[] = [
  {
    id: "usage",
    title: "Fetch usage",
    keywords: "limit quota daily rate fmcsa census motus carriers",
    C: UsageSection,
  },
  {
    id: "profile",
    title: "Profile",
    keywords: "name company punch line commission dispatcher",
    C: ProfileSection,
  },
  {
    id: "appearance",
    title: "Appearance",
    keywords: "theme dark cream light",
    C: AppearanceSection,
  },
  {
    id: "timezone",
    title: "Time zone",
    keywords: "timezone clock",
    C: TimezoneSection,
  },
  {
    id: "calendar",
    title: "Calendar & days off",
    keywords:
      "holiday holidays weekend working days christmas vacation sequence day count",
    C: CalendarSection,
  },
  {
    id: "dialer",
    title: "Dialer",
    keywords: "call tel google voice auto dial cap",
    C: DialerSection,
  },
  {
    id: "mail",
    title: "Mail",
    keywords: "smtp email test cap signature warm-up spacing deliverability",
    C: MailSection,
  },
  {
    id: "followups",
    title: "Follow-ups",
    keywords: "reminder notification desktop",
    C: FollowUpsSection,
  },
  {
    id: "findleads",
    title: "Find leads",
    keywords: "import sequence",
    C: FindLeadsSection,
  },
  {
    id: "research",
    title: "Research links",
    keywords: "safer sms links dot mc",
    C: ResearchSection,
  },
  {
    id: "market",
    title: "Market",
    keywords: "spot rates diesel loads per truck",
    C: MarketSection,
  },
  {
    id: "data",
    title: "Data",
    keywords: "export import clear backup delete leads storage",
    C: DataSection,
  },
  {
    id: "install",
    title: "Install as app",
    keywords: "pwa home screen",
    C: InstallSection,
  },
  { id: "about", title: "About", keywords: "version", C: AboutSection },
];
