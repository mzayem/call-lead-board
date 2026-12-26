"use client";
import { fmtDate } from "@/lib/format";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { useStore, useSettings } from "@/lib/store";
import { afterSend, api, logActivity } from "@/lib/client";
import {
  EMAIL_FULL,
  queueMail,
  useEmailFull,
  useQueuedMail,
} from "@/lib/mail-queue";
import type { Lead } from "@/lib/types";
import { toast } from "@/components/app/toast";
import { offerLink } from "@/lib/offers";
import { Field, LeadPicker, PromptDialog, isEmail } from "./ui";

const CLAUSES: { id: string; text: string }[] = [
  {
    id: "scope",
    text: "{{dispatcher}} of {{company}} will source, negotiate and book loads on behalf of {{carrier}}.",
  },
  {
    id: "fee",
    text: "{{carrier}} agrees to pay {{company}} a dispatch fee of {{commission}}% of the gross linehaul rate of each load booked.",
  },
  {
    id: "auth",
    text: "{{carrier}} confirms it holds active operating authority, insurance and safety rating required to haul the loads.",
  },
  {
    id: "nocontract",
    text: "Either party may end this agreement at any time with written notice; there is no minimum term.",
  },
  {
    id: "pay",
    text: "{{carrier}} remains responsible for its own invoicing unless otherwise agreed; the dispatch fee is due within 7 days of the load being paid.",
  },
  {
    id: "noguar",
    text: "{{company}} does not guarantee a minimum number of loads or a minimum rate.",
  },
  {
    id: "conf",
    text: "Both parties will keep rates, customers and terms confidential.",
  },
];

export function AgreementTab() {
  const [ag, setAg] = useStore("agreement");
  const [settings] = useSettings();
  const kept = ag.kept;
  const [d, setD] = React.useState({
    title: kept?.title ?? "Dispatch Service Agreement",
    body: kept?.body ?? "",
    company: kept?.company ?? settings.company,
    dispatcher: kept?.dispatcher ?? settings.userName,
    commission: kept?.commission ?? settings.commissionRate,
    logo: kept?.logo,
  });
  const [terms, setTerms] = React.useState("");
  const [checked, setChecked] = React.useState<Set<string>>(
    new Set(["scope", "fee", "nocontract"]),
  );
  const [lead, setLead] = React.useState<Lead | null>(null);
  const queued = useQueuedMail();
  const emailFull = useEmailFull();
  const build = () => {
    const body =
      CLAUSES.filter((c) => checked.has(c.id))
        .map((c, i) => `${i + 1}. ${c.text}`)
        .join("\n\n") + (terms.trim() ? `\n\n${terms.trim()}` : "");
    setD((x) => ({ ...x, body }));
  };
  const merge = (t: string, carrier: string) =>
    t
      .replace(/\{\{carrier\}\}/g, carrier)
      .replace(/\{\{dispatcher\}\}/g, d.dispatcher || "[dispatcher]")
      .replace(/\{\{company\}\}/g, d.company || "[company]")
      .replace(/\{\{commission\}\}/g, String(d.commission));
  const carrierName = lead ? lead.company : "[Carrier]";
  const keep = () => {
    if (!d.body.trim()) return toast.error("Add agreement text first");
    setAg((p) => ({ ...p, kept: { ...d } }));
    toast.success("Agreement kept");
  };
  const dirty =
    !kept ||
    JSON.stringify(kept) !==
      JSON.stringify({ ...d, logo: d.logo ?? kept.logo });
  const link = async () => {
    const k = ag.kept;
    if (!k) throw new Error("Keep the agreement first");
    return offerLink("sign", {
      title: k.title,
      text: merge(k.body, lead?.company ?? ""),
      company: k.company,
      dispatcher: k.dispatcher,
      logo: k.logo,
      carrier: lead?.company ?? "",
      leadId: lead?.id,
      carrierEmail: undefined,
    });
  };
  const email = async (to: string, subject: string) => {
    const u = await link();
    await api("/api/email/send", {
      method: "POST",
      json: {
        to,
        subject,
        text: `Hi ${lead?.ownerName?.split(" ")[0] || "there"},\n\nPlease review and sign our agreement here:\n${u}\n\n${d.dispatcher}\n${d.company}`,
      },
    });
  };
  const needCarrier = () => {
    if (!lead) {
      toast.error("Choose a carrier first");
      return false;
    }
    return true;
  };
  const logo = (file?: File) => {
    if (!file) return;
    if (file.size > 100_000) return toast.error("Logo must be under 100KB");
    const r = new FileReader();
    r.onload = () => setD((x) => ({ ...x, logo: String(r.result) }));
    r.readAsDataURL(file);
  };
  const [ask, setAsk] = React.useState<"preview" | "test" | null>(null);
  const submitAsk = (to: string) => {
    const kind = ask;
    setAsk(null);
    if (!kind) return;
    if (!isEmail(to)) return toast.error("Invalid email");
    queueMail({
      key: `agreement-${kind}:${to}`,
      label: `agreement ${kind} to ${to}`,
      send: () =>
        email(to, `[${kind === "preview" ? "Preview" : "Test"}] ${d.title}`),
    });
  };
  const run = (fn: () => Promise<void>) =>
    fn().catch((e) => toast.error((e as Error).message));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <PromptDialog
        open={!!ask}
        title={ask === "test" ? "Email me a test" : "Email me a preview"}
        label={ask === "test" ? "Email the test to" : "Email the preview to"}
        onSubmit={submitAsk}
        onClose={() => setAsk(null)}
      />
      <div className="space-y-3">
        <div className="rounded-xl border border-border p-3 text-sm">
          <div className="mb-1 font-medium">Terms</div>
          <p className="mb-2 text-xs text-muted-foreground">
            AI drafting is not configured. Pick clauses and add your own terms.
          </p>
          <div className="space-y-1">
            {CLAUSES.map((c) => (
              <label key={c.id} className="flex gap-2 text-xs">
                <Checkbox
                  checked={checked.has(c.id)}
                  onCheckedChange={(v) =>
                    setChecked((p) => {
                      const n = new Set(p);
                      v ? n.add(c.id) : n.delete(c.id);
                      return n;
                    })
                  }
                />
                {c.text}
              </label>
            ))}
          </div>
          <Textarea
            rows={2}
            className="mt-2"
            placeholder="Extra terms (optional)"
            value={terms}
            onChange={(e) => setTerms(e.target.value)}
            aria-label="Extra terms"
          />
          <Button size="sm" variant="outline" className="mt-2" onClick={build}>
            Build agreement text
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Company">
            <Input
              value={d.company}
              onChange={(e) => setD({ ...d, company: e.target.value })}
            />
          </Field>
          <Field label="Your name">
            <Input
              value={d.dispatcher}
              onChange={(e) => setD({ ...d, dispatcher: e.target.value })}
            />
          </Field>
          <Field label="Commission %">
            <Input
              type="number"
              value={d.commission}
              onChange={(e) =>
                setD({ ...d, commission: Number(e.target.value) })
              }
            />
          </Field>
          <Field label="Title">
            <Input
              value={d.title}
              onChange={(e) => setD({ ...d, title: e.target.value })}
            />
          </Field>
        </div>
        <Field label="Logo (under 100KB)">
          <Input
            type="file"
            accept="image/*"
            onChange={(e) => logo(e.target.files?.[0])}
          />
        </Field>
        <Field label="Body ({{carrier}} {{dispatcher}} {{company}} {{commission}})">
          <Textarea
            rows={8}
            className="min-h-40"
            value={d.body}
            onChange={(e) => setD({ ...d, body: e.target.value })}
          />
        </Field>
        <Button onClick={keep}>{dirty ? "Keep this agreement" : "Kept"}</Button>
        <div className="space-y-2 rounded-xl border border-border p-3">
          <div className="text-sm font-medium">
            Carrier:{" "}
            {lead
              ? `${lead.ownerName || lead.company} (${lead.email || "no email"})`
              : "none chosen"}
          </div>
          <LeadPicker onPick={setLead} />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={!kept}
              onClick={() =>
                run(async () => {
                  window.open(await link(), "_blank");
                })
              }
            >
              Open the link
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!kept || emailFull}
              onClick={() => setAsk("preview")}
            >
              {emailFull ? EMAIL_FULL : "Email me a preview"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!kept || emailFull}
              onClick={() => setAsk("test")}
            >
              {emailFull ? EMAIL_FULL : "Email me a test"}
            </Button>
            <Button
              size="sm"
              disabled={!kept || emailFull}
              loading={!!lead && queued.has(`agreement:${lead.id}`)}
              onClick={() => {
                if (!needCarrier()) return;
                if (!isEmail(lead!.email))
                  return toast.error("Carrier has no valid email");
                const carrier = lead!,
                  to = carrier.email!;
                queueMail({
                  key: `agreement:${carrier.id}`,
                  label: `agreement to ${carrier.company}`,
                  send: async () => {
                    await email(to, `${d.company}: ${d.title}`);
                    await afterSend(async () => {
                      setAg((p) => ({
                        ...p,
                        sent: [
                          {
                            leadId: carrier.id,
                            at: new Date().toISOString(),
                            to,
                          },
                          ...p.sent,
                        ],
                      }));
                      await logActivity({
                        leadId: carrier.id,
                        type: "agreement",
                        subject: d.title,
                        note: `Agreement sent to ${to}`,
                      });
                    });
                  },
                });
              }}
            >
              {emailFull ? EMAIL_FULL : "Send agreement"}
            </Button>
          </div>
          {!kept && (
            <p className="text-xs text-muted-foreground">
              Keep the agreement before sending.
            </p>
          )}
          {ag.sent.length > 0 && (
            <div className="text-xs text-muted-foreground">
              Sent:{" "}
              {ag.sent
                .slice(0, 5)
                .map((s) => `${s.to} (${fmtDate(s.at)})`)
                .join(", ")}
            </div>
          )}
        </div>
      </div>
      <div className="relative rounded-xl border border-border bg-card p-5">
        <Badge
          variant="secondary"
          className="absolute right-3 top-3 uppercase tracking-wide"
        >
          Draft
        </Badge>
        {d.logo && <img src={d.logo} alt="Logo" className="mb-3 h-10" />}
        <h2 className="mb-3 text-lg font-semibold">{d.title}</h2>
        <pre className="whitespace-pre-wrap font-sans text-sm">
          {merge(d.body, carrierName) || "Your agreement text appears here."}
        </pre>
      </div>
    </div>
  );
}
