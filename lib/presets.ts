import type { Sequence, EmailTemplate, SeqStep } from "./types";

export const BUILTIN_TEMPLATES: EmailTemplate[] = [
  { id:"t-intro", name:"Intro", isDefault:true, builtIn:true, subject:"Quick question, {{first}}", body:"Hi {{first}},\n\nI'm {{dispatcher}} with {{company}}. We dispatch for owner-operators and small fleets{{where}}: we find the loads, negotiate rates and handle the paperwork so you can stay behind the wheel.\n\nAre you open to a quick call this week?\n\nThanks," },
  { id:"t-cover", name:"Cover your truck this week", builtIn:true, subject:"Is your truck covered this week?", body:"Hi {{first}},\n\nIf {{company}} has open days on the calendar, I can line up loads for you this week. Tell me where your truck is and where you want to go, and I'll send options.\n\nThanks," },
  { id:"t-miles", name:"More paid miles", builtIn:true, subject:"More paid miles for {{company}}", body:"Hi {{first}},\n\nMost of our carriers gain paid miles by cutting deadhead and negotiating better rates. I'd like to show you what that looks like for {{trucks}} truck(s) like yours.\n\nWorth a 5-minute call?\n\nThanks," },
  { id:"t-brokers", name:"We handle broker calls", builtIn:true, subject:"Stop chasing brokers", body:"Hi {{first}},\n\nWe take the broker calls, rate negotiation and follow-ups off your plate. You just pick the load you like.\n\nWant to try it on one load?\n\nThanks," },
  { id:"t-paperwork", name:"Paperwork ready", builtIn:true, subject:"We can have you set up today", body:"Hi {{first}},\n\nOur onboarding is short: MC {{mc}} and DOT {{dot}} on file, a one-page agreement, and we can book your first load the same day.\n\nShall I send it over?\n\nThanks," },
  { id:"t-answers", name:"Someone who answers", builtIn:true, subject:"A dispatcher who picks up", body:"Hi {{first}},\n\nWhen you call, a real person answers. Rates, detention, issues on the road: one number.\n\nGive me a call back when you can: {{phone}}.\n\nThanks," },
  { id:"t-grow", name:"Grow without office work", builtIn:true, subject:"Grow without hiring an office", body:"Hi {{first}},\n\nIf you're thinking about adding trucks{{where}}, we can handle the load-finding and back office so the extra truck doesn't mean extra admin.\n\nOpen to talking?\n\nThanks," },
  { id:"t-breakup", name:"Break-up", builtIn:true, subject:"Should I close your file?", body:"Hi {{first}},\n\nI haven't heard back, so I'll assume the timing isn't right and close your file. If that changes, just reply to this email.\n\nWishing {{company}} a strong season.\n\nThanks," },
  { id:"t-notint", name:"Not interested / door open", builtIn:true, subject:"No problem, {{first}}", body:"Hi {{first}},\n\nUnderstood, thanks for letting me know. If you ever want a second set of eyes on rates or help covering a truck, my door is open.\n\nThanks," },
];

const D = (day: number, call: boolean, email: boolean, templateId: string|null, extra: Partial<SeqStep> = {}): SeqStep =>
  ({ day, call, email, text: false, templateId, talkTrack: call ? "Intro: who you are, why you're calling, ask about open trucks / lanes." : "", ...extra });

export const PRESET_SEQUENCES: Sequence[] = [
  { id:"seq-14", name:"14-day call + email", countWeekends:false, showTalkTrack:true, steps:[
    D(1,true,true,"t-intro"), D(4,true,true,"t-cover"), D(7,true,true,"t-brokers"), D(10,true,true,"t-paperwork"), D(13,true,true,"t-answers"),
    D(14,false,true,"t-breakup",{ breakup:true }) ] },
  { id:"seq-7", name:"7-day call + email", countWeekends:false, showTalkTrack:true, steps:[
    D(1,true,true,"t-intro"), D(3,true,true,"t-cover"), D(5,true,true,"t-brokers"), D(7,false,true,"t-breakup",{ breakup:true }) ] },
  { id:"seq-email", name:"Email only", countWeekends:false, showTalkTrack:false, steps:[
    D(1,false,true,"t-intro"), D(3,false,true,"t-miles"), D(6,false,true,"t-brokers"), D(9,false,true,"t-grow"), D(12,false,true,"t-breakup",{ breakup:true }) ] },
  { id:"seq-call", name:"Call only", countWeekends:false, showTalkTrack:true, steps:[ D(1,true,false,null), D(3,true,false,null), D(6,true,false,null), D(10,true,false,null) ] },
];
