export type Lead = {
  id: string;
  createdAt: string;
  updatedAt: string;
  company: string;
  ownerName: string | null;
  phone: string | null;
  phone2: string | null;
  email: string | null;
  state: string | null;
  city: string | null;
  zip: string | null;
  timezone: string | null;
  dotNumber: string | null;
  mcNumber: string | null;
  trucks: number | null;
  equipment: string[];
  cargo: string[];
  authorityStatus: string | null;
  authorityDate: string | null;
  source: string | null;
  stage: string;
  status: string;
  tags: string[];
  note: string | null;
  owner: string | null;
  sequenceId: string | null;
  sequenceName: string | null;
  sequenceStart: string | null;
  stepIndex: number;
  stepLabel: string | null;
  nextDueAt: string | null;
  callCount: number;
  connectCount: number;
  emailCount: number;
  lastCallAt: string | null;
  lastDisposition: string | null;
  lastActivityAt: string | null;
  followUpAt: string | null;
  followUpPriority: string | null;
  followUpNotified: boolean;
  segment: number | null;
  leadType: string | null;
  priority: string | null;
  score: number | null;
  opener: string | null;
  talkingPoint: string | null;
  hauling: string | null;
  drivers: number | null;
  milesReported: string | null;
  watchOuts: string | null;
  address: string | null;
};
export type ActivityType =
  | "call"
  | "email"
  | "text"
  | "skip"
  | "note"
  | "stage"
  | "import"
  | "enrich"
  | "followup"
  | "agreement"
  | "offer";
export type Activity = {
  id: string;
  leadId: string;
  at: string;
  type: ActivityType;
  by: string | null;
  disposition: string | null;
  connected: boolean;
  subject: string | null;
  body: string | null;
  note: string | null;
  number: string | null;
  lead?: { company: string; ownerName: string | null };
};

export type SeqStep = {
  day: number;
  call: boolean;
  email: boolean;
  text: boolean;
  templateId?: string | null;
  talkTrack?: string;
  smsBody?: string;
  breakup?: boolean;
};
export type Sequence = {
  id: string;
  name: string;
  countWeekends: boolean;
  showTalkTrack: boolean;
  steps: SeqStep[];
};
export type EmailTemplate = {
  id: string;
  name: string;
  subject: string;
  body: string;
  isDefault?: boolean;
  builtIn?: boolean;
};
export type ResearchLink = { label: string; url: string };
export type Settings = {
  userName: string;
  company: string;
  punchLine: string;
  theme: "dark" | "cream";
  timezone: string; // "auto" or IANA
  dialer: "copy" | "tel" | "gvoice" | "custom";
  dialerTemplate: string;
  autoDialNext: boolean;
  activeSequenceId: string | null;
  signature: string;
  signatureHtml?: string;
  dailyEmailCap: number;
  dailyCallCap: number;
  sendSpacingSec: number;
  remindMinutes: number;
  commissionRate: number;
  askSequenceAfterImport: boolean;
  researchLinks: ResearchLink[];
  spotRates: {
    van: number | null;
    reefer: number | null;
    flatbed: number | null;
    asOf?: string;
  };
  manualDiesel: number | null;
  loadsPerTruck: Record<string, number>;
  callbackPhone: string;
  hiddenCards: string[];
  sidebarCollapsed: boolean;
  /** Days that count toward a sequence: 0=Sun..6=Sat. */
  workDays: number[];
  /** Days off (YYYY-MM-DD, local). They never count as a sequence day. */
  holidays: { date: string; name?: string }[];
};
export type SmtpConfig = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  imapHost?: string;
  imapPort?: number;
  /** Browser view only: a password is saved on the server (it is never sent back). */
  passSet?: boolean;
};
export type SavedFilter = { name: string; scope: string; query: string };
export type Lane = { id: string; from: string; to: string; equipment: string };
export type LoadOffer = Record<string, unknown> & {
  id: string;
  status: "new" | "accepted" | "passed";
  createdAt: string;
};
export type LeadExtras = {
  contacts?: { name: string; phone?: string; email?: string }[];
  opportunities?: {
    id: string;
    title: string;
    value: number;
    status: "open" | "won" | "lost";
    at: string;
  }[];
  equipmentNotes?: string;
  trailerLength?: string;
  weightCapacity?: string;
  preferredStates?: string;
  brokerPrefs?: string;
  targetRpm?: number | null;
};
export type Chatter = { leadId: string; at: string; by: string; text: string };
export type HistoryEntry = {
  leadId: string;
  at: string;
  by: string;
  changes: { field: string; from: unknown; to: unknown }[];
};
