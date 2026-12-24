"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { useSettings, exportAll, importAll, clearAll, usageKB, useStore, smtpReady, smtpFrom } from "@/lib/store";
import { api, emailsSentToday } from "@/lib/client";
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
  return [s, (k, v) => set(p => ({ ...p, [k]: v }))];
}
const num = (v: string) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const numOrNull = (v: string) => (v.trim() === "" ? null : num(v));

export function ProfileSection() {
  const [s, up] = useUp();
  return <Section id="profile" title="Profile">
    <Row label="Your name" hint="Used for {{dispatcher}} and 'Dialed by'" htmlFor="p-name"><Input id="p-name" value={s.userName} onChange={e => up("userName", e.target.value)} /></Row>
    <Row label="Company" htmlFor="p-co"><Input id="p-co" value={s.company} onChange={e => up("company", e.target.value)} /></Row>
    <Row label="Punch line" htmlFor="p-pl"><Input id="p-pl" value={s.punchLine} onChange={e => up("punchLine", e.target.value)} /></Row>
    <Row label="Callback phone" hint="Used as {{myPhone}} in email templates" htmlFor="p-cb"><Input id="p-cb" inputMode="tel" placeholder="(214) 506-0853" value={s.callbackPhone} onChange={e => up("callbackPhone", e.target.value)} /></Row>
    <Row label="Commission rate %" htmlFor="p-cr"><Input id="p-cr" type="number" className="w-28" value={s.commissionRate} onChange={e => up("commissionRate", num(e.target.value))} /></Row>
  </Section>;
}
export function AppearanceSection() {
  const [s, up] = useUp();
  return <Section id="appearance" title="Appearance">
    <Row label="Theme"><Seg label="Theme" value={s.theme} onChange={v => up("theme", v)} options={[{ v: "dark", l: "Dark" }, { v: "cream", l: "Cream" }]} /></Row>
  </Section>;
}
export function TimezoneSection() {
  const [s, up] = useUp();
  const zones = ["auto", ...Object.values(TZ_IANA)];
  return <Section id="timezone" title="Time zone">
    <Row label="Your time zone" htmlFor="tz"><SelectField id="tz" value={s.timezone} onChange={v => up("timezone", v)}
      options={zones.map(z => ({ value: z, label: z === "auto" ? `Auto (${Intl.DateTimeFormat().resolvedOptions().timeZone})` : z }))} /></Row>
  </Section>;
}
export function DialerSection() {
  const [s, up] = useUp();
  return <Section id="dialer" title="Dialer">
    <Row label="Dial with"><Seg label="Dialer" value={s.dialer} onChange={v => up("dialer", v)} options={[{ v: "copy", l: "Copy number" }, { v: "tel", l: "tel: link" }, { v: "gvoice", l: "Google Voice" }, { v: "custom", l: "Custom URL" }]} /></Row>
    {s.dialer === "custom" && <Row label="URL template" hint="Use {phone} (10 digits)" htmlFor="d-url"><Input id="d-url" value={s.dialerTemplate} onChange={e => up("dialerTemplate", e.target.value)} /></Row>}
    <Row label="Auto-dial next"><Check label="Open the next lead after saving a call" checked={s.autoDialNext} onChange={v => up("autoDialNext", v)} /></Row>
    <Row label="Daily call cap" htmlFor="d-cap"><Input id="d-cap" type="number" className="w-28" value={s.dailyCallCap} onChange={e => up("dailyCallCap", num(e.target.value))} /></Row>
  </Section>;
}
export function MailSection() {
  const [s, up] = useUp();
  const [smtp, setSmtp] = useStore("smtp");
  const set = (p: Partial<typeof smtp>) => setSmtp(c => ({ ...c, ...p }));
  const ready = smtpReady(smtp);
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(0);
  useEffect(() => { setSent(emailsSentToday()); }, []);
  async function test(withTo: boolean) {
    setBusy(true);
    try {
      const r = await api<{ ok: boolean; sent: boolean; saved?: boolean; saveError?: string | null; sentFolder?: string | null }>("/api/email/test", { method: "POST", json: withTo ? { to } : {} });
      if (r.saved === false) toast.error(`Test sent, but not saved to Sent: ${r.saveError}`);
      else toast.success((r.sent ? `Test sent to ${to}` : "SMTP connection OK") + (r.sentFolder ? ` · IMAP OK, copies go to "${r.sentFolder}"` : ""));
    } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  }
  return <Section id="mail" title="Mail">
    <Row label="SMTP status">
      <p className="text-sm">{ready ? <>Ready. From <b>{smtpFrom(smtp)}</b></> : <span className="text-destructive">Not set up. Enter host, username and password below.</span>}</p>
      <p className="text-xs text-muted-foreground">Saved in this browser only, so set it up again on each device. The password is not encrypted, and is left out of exports.</p>
      <Button size="sm" variant="outline" disabled={busy || !ready} onClick={() => test(false)}>Test connection</Button>
    </Row>
    <Row label="SMTP host" htmlFor="m-host"><Input id="m-host" placeholder="smtp.hostinger.com" value={smtp.host} onChange={e => set({ host: e.target.value })} /></Row>
    <Row label="Port" hint="465 (SSL) or 587 (STARTTLS)"><Seg label="Port" value={String(smtp.port)} onChange={v => set({ port: Number(v), secure: v === "465" })} options={["465", "587", "2525", "25"].map(v => ({ v, l: v }))} /></Row>
    <Row label="Username" htmlFor="m-user"><Input id="m-user" autoComplete="off" placeholder="you@yourdomain.com" value={smtp.user} onChange={e => set({ user: e.target.value })} /></Row>
    <Row label="Password" htmlFor="m-pass"><Input id="m-pass" type="password" autoComplete="new-password" value={smtp.pass} onChange={e => set({ pass: e.target.value })} /></Row>
    <Row label="From" hint="Optional. Defaults to the username" htmlFor="m-from"><Input id="m-from" placeholder="Your Name <you@yourdomain.com>" value={smtp.from} onChange={e => set({ from: e.target.value })} /></Row>
    <Row label="IMAP host" hint="Optional. Keeps a copy of every email in your Sent folder" htmlFor="m-imap"><div className="flex gap-2"><Input id="m-imap" placeholder="imap.hostinger.com" value={smtp.imapHost ?? ""} onChange={e => set({ imapHost: e.target.value })} /><Button size="sm" variant="outline" type="button" onClick={() => set({ imapHost: smtp.host.replace(/^smtp\./i, "imap.") })}>Use {smtp.host.replace(/^smtp\./i, "imap.") || "imap.…"}</Button></div></Row>
    <Row label="IMAP port" hint="993 (SSL) is standard"><Seg label="IMAP port" value={String(smtp.imapPort ?? 993)} onChange={v => set({ imapPort: Number(v) })} options={["993", "143"].map(v => ({ v, l: v }))} /></Row>
    <Row label="Send test to" htmlFor="m-to"><div className="flex gap-2"><Input id="m-to" type="email" placeholder="you@example.com" value={to} onChange={e => setTo(e.target.value)} /><Button size="sm" disabled={busy || !to || !ready} onClick={() => test(true)}>Send</Button></div></Row>
    <Row label="Daily email cap" hint="Warm-up: ramp 10 to 50 per day over a few weeks" htmlFor="m-cap"><Input id="m-cap" type="number" className="w-28" value={s.dailyEmailCap} onChange={e => up("dailyEmailCap", num(e.target.value))} /><p className="text-xs text-muted-foreground">Sent today: {sent} / {s.dailyEmailCap}</p></Row>
    <Row label="Seconds between bulk sends" htmlFor="m-sp"><Input id="m-sp" type="number" className="w-28" value={s.sendSpacingSec} onChange={e => up("sendSpacingSec", num(e.target.value))} /></Row>
    <Row label="Signature" hint="Rich text. Appended after a -- line" htmlFor="m-sig"><RichSignature html={s.signatureHtml ?? ""} onChange={(h, t) => { up("signatureHtml", h); up("signature", t); }} /></Row>
    <Row label="Deliverability checklist"><ul className="list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
      <li>SPF, DKIM and DMARC records set for your sending domain</li><li>Warm up slowly; stay under your daily cap</li><li>Plain text, no tracking pixels, few links</li><li>Honour unsubscribes and bounces quickly</li></ul></Row>
  </Section>;
}
export function FollowUpsSection() {
  const [s, up] = useUp();
  const [perm, setPerm] = useState<string>("unsupported");
  useEffect(() => { if (typeof Notification !== "undefined") setPerm(Notification.permission); }, []);
  return <Section id="followups" title="Follow-ups">
    <Row label="Remind me (minutes before)" htmlFor="f-min"><Input id="f-min" type="number" className="w-28" value={s.remindMinutes} onChange={e => up("remindMinutes", num(e.target.value))} /></Row>
    <Row label="Desktop notifications"><div className="flex items-center gap-2"><Button size="sm" variant="outline" disabled={perm === "granted" || perm === "unsupported"}
      onClick={async () => setPerm(await Notification.requestPermission())}>{perm === "granted" ? "Enabled" : "Enable"}</Button><span className="text-sm text-muted-foreground">Permission: {perm}</span></div></Row>
  </Section>;
}
export function FindLeadsSection() {
  const [s, up] = useUp();
  return <Section id="findleads" title="Find leads">
    <Row label="After import"><Check label="Ask to add imported leads to a sequence" checked={s.askSequenceAfterImport} onChange={v => up("askSequenceAfterImport", v)} /></Row>
  </Section>;
}
export function ResearchSection() {
  const [s, up] = useUp();
  const links = s.researchLinks;
  const set = (i: number, k: "label" | "url", v: string) => up("researchLinks", links.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  return <Section id="research" title="Research links">
    <p className="text-xs text-muted-foreground">Templates can use {"{dot}"} {"{mc}"} {"{company}"}</p>
    {links.map((l, i) => (
      <div key={i} className="flex gap-2">
        <Input aria-label="Label" className="w-32" value={l.label} onChange={e => set(i, "label", e.target.value)} />
        <Input aria-label="URL template" value={l.url} onChange={e => set(i, "url", e.target.value)} />
        <Button size="sm" variant="destructive" onClick={() => up("researchLinks", links.filter((_, j) => j !== i))}>Remove</Button>
      </div>
    ))}
    <Button size="sm" variant="outline" onClick={() => up("researchLinks", [...links, { label: "New", url: "https://" }])}>Add link</Button>
  </Section>;
}
export function MarketSection() {
  const [s, up] = useUp();
  const r = s.spotRates;
  const setR = (k: "van" | "reefer" | "flatbed", v: string) => up("spotRates", { ...r, [k]: numOrNull(v), asOf: new Date().toISOString().slice(0, 10) });
  return <Section id="market" title="Market">
    <Row label="Spot rates ($/mi)" hint={r.asOf ? `As of ${r.asOf}` : undefined}>
      <div className="flex flex-wrap gap-2">{(["van", "reefer", "flatbed"] as const).map(k => (
        <label key={k} className="text-sm capitalize">{k}<Input type="number" step="0.01" className="mt-1 w-24" value={r[k] ?? ""} onChange={e => setR(k, e.target.value)} /></label>))}</div>
    </Row>
    <Row label="Manual diesel $/gal" hint="Used when no EIA key" htmlFor="mk-d"><Input id="mk-d" type="number" step="0.01" className="w-28" value={s.manualDiesel ?? ""} onChange={e => up("manualDiesel", numOrNull(e.target.value))} /></Row>
    <Row label="Loads per truck by state" hint="Higher = easier to deliver into">
      <div className="grid max-h-72 grid-cols-2 gap-x-4 gap-y-1 overflow-auto sm:grid-cols-3">
        {Object.entries(STATE_NAMES).map(([st, name]) => (
          <label key={st} className="flex items-center gap-2 text-sm"><span className="w-24 truncate" title={name}>{st} {name}</span>
            <Input type="number" step="0.1" className="h-7 w-20" aria-label={`${name} loads per truck`} value={s.loadsPerTruck[st] ?? ""}
              onChange={e => { const lp = { ...s.loadsPerTruck }; const v = numOrNull(e.target.value); if (v == null) delete lp[st]; else lp[st] = v; up("loadsPerTruck", lp); }} /></label>))}
      </div>
    </Row>
  </Section>;
}
export function DataSection() {
  const [kb, setKb] = useState(0);
  const [dbCount, setDbCount] = useState<number | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  const [, ] = useStore("emailLog");
  const refresh = () => { setKb(usageKB()); api<{ total: number }>("/api/leads/stats").then(r => setDbCount(r.total)).catch(() => {}); };
  useEffect(refresh, []);
  function exp() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(exportAll(), null, 2)], { type: "application/json" }));
    a.download = `dispatch-desk-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  }
  async function imp(f: File) {
    try { const o = JSON.parse(await f.text()); if (typeof o !== "object" || !o) throw new Error(); importAll(o); toast.success("Imported"); refresh(); } catch { toast.error("Not a valid export file"); }
  }
  async function clear() { if (await confirmDialog("Clear all local settings and data in this browser? Leads in the database are kept.")) { clearAll(); toast.success("Local data cleared"); refresh(); } }
  async function delAll() {
    if (!(await confirmDialog(`Permanently delete ALL ${dbCount ?? ""} leads and their activity from the database?`))) return;
    try { await api("/api/leads/bulk", { method: "DELETE", json: { all: true } }); toast.success("All leads deleted"); setTyped(""); refresh(); window.dispatchEvent(new Event("dd:changed")); }
    catch (e) { toast.error((e as Error).message); }
  }
  return <Section id="data" title="Data">
    <Row label="Backup"><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={exp}>Export JSON</Button>
      <Button size="sm" variant="outline" onClick={() => file.current?.click()}>Import JSON</Button>
      <Input ref={file} type="file" accept="application/json" hidden onChange={e => { const f = e.target.files?.[0]; if (f) imp(f); e.target.value = ""; }} />
      <Button size="sm" variant="destructive" onClick={clear}>Clear local data</Button></div></Row>
    <Row label="Usage"><p className="text-sm text-muted-foreground">Local storage: {kb} KB · Leads in database: {dbCount ?? "..."}</p></Row>
    <Row label="Delete all leads" hint='Type "DELETE" to enable'><div className="flex gap-2"><Input aria-label="Type DELETE" className="w-32" value={typed} onChange={e => setTyped(e.target.value)} />
      <Button size="sm" variant="destructive" disabled={typed !== "DELETE"} onClick={delAll}>Delete all leads</Button></div></Row>
  </Section>;
}
type UsageInfo = { carriers: { limit: number; used: number }; motus: { limit: number; used: number }; day: string };
export function UsageSection() {
  const [u, setU] = useState<UsageInfo | null>(null);
  const [draft, setDraft] = useState({ carriers: "", motus: "" });
  const [busy, setBusy] = useState(false);
  const show = (j: UsageInfo) => { setU(j); setDraft({ carriers: String(j.carriers.limit), motus: String(j.motus.limit) }); };
  useEffect(() => { api<UsageInfo>("/api/usage").then(show).catch(e => toast.error((e as Error).message)); }, []);
  async function save() {
    setBusy(true);
    try { show(await api<UsageInfo>("/api/usage", { method: "PUT", json: { carriers: num(draft.carriers), motus: num(draft.motus) } })); toast.success("Limits saved"); }
    catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  }
  return <Section id="usage" title="Fetch usage">
    {([["carriers", "Carriers per day"], ["motus", "Motus checks per day"]] as const).map(([k, label]) => (
      <Row key={k} label={label} htmlFor={`u-${k}`}>
        <Input id={`u-${k}`} type="number" min={0} className="w-28" value={draft[k]} onChange={e => setDraft(d => ({ ...d, [k]: e.target.value }))} />
        {u && <><Progress value={u[k].limit ? Math.min(100, (u[k].used / u[k].limit) * 100) : 100} /><p className="text-xs text-muted-foreground">{u[k].used.toLocaleString()} of {u[k].limit.toLocaleString()} used today ({u.day})</p></>}
      </Row>
    ))}
    <Row label="Shared by everyone" hint="Resets at midnight US Eastern"><Button size="sm" disabled={busy || !u} onClick={save}>Save limits</Button></Row>
  </Section>;
}
export function InstallSection() {
  return <Section id="install" title="Install as app">
    <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
      <li>Chrome / Edge desktop: click the install icon in the address bar, or menu, Install Dispatch Desk.</li>
      <li>iPhone / iPad: Share, then Add to Home Screen.</li>
      <li>Android: menu, Add to Home screen.</li>
    </ul>
  </Section>;
}
export function AboutSection() {
  return <Section id="about" title="About"><p className="text-sm text-muted-foreground">Dispatch Desk v0.1.0. Carrier outreach CRM for truck dispatchers. Leads and activity live in your database; settings and templates live in this browser.</p></Section>;
}

export const SETTINGS_SECTIONS: { id: string; title: string; keywords: string; C: () => React.ReactElement }[] = [
  { id: "usage", title: "Fetch usage", keywords: "limit quota daily rate fmcsa census motus carriers", C: UsageSection },
  { id: "profile", title: "Profile", keywords: "name company punch line commission dispatcher", C: ProfileSection },
  { id: "appearance", title: "Appearance", keywords: "theme dark cream light", C: AppearanceSection },
  { id: "timezone", title: "Time zone", keywords: "timezone clock", C: TimezoneSection },
  { id: "dialer", title: "Dialer", keywords: "call tel google voice auto dial cap", C: DialerSection },
  { id: "mail", title: "Mail", keywords: "smtp email test cap signature warm-up spacing deliverability", C: MailSection },
  { id: "followups", title: "Follow-ups", keywords: "reminder notification desktop", C: FollowUpsSection },
  { id: "findleads", title: "Find leads", keywords: "import sequence", C: FindLeadsSection },
  { id: "research", title: "Research links", keywords: "safer sms links dot mc", C: ResearchSection },
  { id: "market", title: "Market", keywords: "spot rates diesel loads per truck", C: MarketSection },
  { id: "data", title: "Data", keywords: "export import clear backup delete leads storage", C: DataSection },
  { id: "install", title: "Install as app", keywords: "pwa home screen", C: InstallSection },
  { id: "about", title: "About", keywords: "version", C: AboutSection },
];
