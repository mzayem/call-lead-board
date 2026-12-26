import type { Sequence, EmailTemplate, SeqStep } from "./types";

export const BUILTIN_TEMPLATES: EmailTemplate[] = [
  {
    id: "t-intro",
    name: "Intro",
    isDefault: true,
    builtIn: true,
    subject: "Dispatch help for {{company}}",
    body: "Hi {{first}},\n\nI came across {{company}} and saw you're running {{trucksText}}. I'm {{dispatcher}}, a dispatcher at {{dispatcherCompany}}. We dispatch for owner-operators and small fleets running under their own authority, anywhere in the lower 48.\n\nWhat we handle for you:\n- Finding loads and negotiating rates with brokers, instead of taking the posted rate\n- Broker setup packets, COIs, rate confirmations, invoices and BOLs\n- Clean paperwork to your factoring company, plus chasing detention, layover and TONU\n\nYou approve every load before it moves, so there is no forced dispatch. Brokers or your factoring company pay you directly, and we never touch your freight money.\n\nWe work with dry van, reefer, flatbed and step deck, power only, box truck and hotshot, including new MC authorities.{{equipmentLine}}\n\nIf it sounds useful, call or text us back at {{myPhone}}, or just reply to this email.\n\nThanks,",
  },
  {
    id: "t-cover",
    name: "Cover your truck this week",
    builtIn: true,
    subject: "Is {{trucksText}} covered this week, {{first}}?",
    body: "Hi {{first}},\n\nI came across {{company}}{{where}} and saw you're running {{trucksText}}. If there are open days on the calendar this week, I'm {{dispatcher}} at {{dispatcherCompany}} and I can line up loads for you. Tell me where the truck is and where you want to go, and I'll send options with the rate already negotiated.\n\nWhat we handle for you:\n- Finding loads and negotiating rates with brokers, instead of taking the posted rate\n- Broker setup packets, COIs, rate confirmations, invoices and BOLs\n- Clean paperwork to your factoring company, plus chasing detention, layover and TONU\n\nYou approve every load before it moves, so there is no forced dispatch. Brokers or your factoring company pay you directly, and we never touch your freight money.\n\nWe work with dry van, reefer, flatbed and step deck, power only, box truck and hotshot, including new MC authorities.{{equipmentLine}}\n\nIf you want us to cover this week, call or text us back at {{myPhone}}, or just reply to this email.\n\nThanks,",
  },
  {
    id: "t-miles",
    name: "More paid miles",
    builtIn: true,
    subject: "More paid miles for {{company}}",
    body: "Hi {{first}},\n\nI saw {{company}} is running {{trucksText}}. Most of the carriers we work with gain paid miles by cutting deadhead and not taking the first posted rate. I'm {{dispatcher}} at {{dispatcherCompany}}, and I'd like to show you what that looks like for a fleet like yours.\n\nWhat we handle for you:\n- Finding loads and negotiating rates with brokers, instead of taking the posted rate\n- Broker setup packets, COIs, rate confirmations, invoices and BOLs\n- Clean paperwork to your factoring company, plus chasing detention, layover and TONU\n\nYou approve every load before it moves, so there is no forced dispatch. Brokers or your factoring company pay you directly, and we never touch your freight money.\n\nWe work with dry van, reefer, flatbed and step deck, power only, box truck and hotshot, including new MC authorities.{{equipmentLine}}\n\nWorth a 5-minute call? Call or text us back at {{myPhone}}, or just reply to this email.\n\nThanks,",
  },
  {
    id: "t-brokers",
    name: "We handle broker calls",
    builtIn: true,
    subject: "Stop chasing brokers, {{first}}",
    body: "Hi {{first}},\n\nI came across {{company}} and saw you're running {{trucksText}}. I'm {{dispatcher}} at {{dispatcherCompany}}. We take the broker calls, rate negotiation and follow-ups off your plate, so you just pick the load you like.\n\nWhat we handle for you:\n- Finding loads and negotiating rates with brokers, instead of taking the posted rate\n- Broker setup packets, COIs, rate confirmations, invoices and BOLs\n- Clean paperwork to your factoring company, plus chasing detention, layover and TONU\n\nYou approve every load before it moves, so there is no forced dispatch. Brokers or your factoring company pay you directly, and we never touch your freight money.\n\nWe work with dry van, reefer, flatbed and step deck, power only, box truck and hotshot, including new MC authorities.{{equipmentLine}}\n\nWant to try it on one load? Call or text us back at {{myPhone}}, or just reply to this email.\n\nThanks,",
  },
  {
    id: "t-paperwork",
    name: "Paperwork ready",
    builtIn: true,
    subject: "We can have {{company}} set up today",
    body: "Hi {{first}},\n\nI came across {{company}} (MC {{mc}}, DOT {{dot}}) and saw you're running {{trucksText}}{{where}}. I'm {{dispatcher}} at {{dispatcherCompany}}. Onboarding is short: your MC and DOT on file, a one-page agreement, and we can book your first load the same day.\n\nWhat we handle for you:\n- Finding loads and negotiating rates with brokers, instead of taking the posted rate\n- Broker setup packets, COIs, rate confirmations, invoices and BOLs\n- Clean paperwork to your factoring company, plus chasing detention, layover and TONU\n\nYou approve every load before it moves, so there is no forced dispatch. Brokers or your factoring company pay you directly, and we never touch your freight money.\n\nWe work with dry van, reefer, flatbed and step deck, power only, box truck and hotshot, including new MC authorities.{{equipmentLine}}\n\nIf you'd like the agreement, call or text us back at {{myPhone}}, or just reply to this email.\n\nThanks,",
  },
  {
    id: "t-answers",
    name: "Someone who answers",
    builtIn: true,
    subject: "A dispatcher who picks up",
    body: "Hi {{first}},\n\nI'm {{dispatcher}} at {{dispatcherCompany}}. I saw {{company}} is running {{trucksText}}, and I wanted to offer something simple: when you call, a real person answers. Rates, detention, issues on the road, all one number.\n\nWhat we handle for you:\n- Finding loads and negotiating rates with brokers, instead of taking the posted rate\n- Broker setup packets, COIs, rate confirmations, invoices and BOLs\n- Clean paperwork to your factoring company, plus chasing detention, layover and TONU\n\nYou approve every load before it moves, so there is no forced dispatch. Brokers or your factoring company pay you directly, and we never touch your freight money.\n\nWe work with dry van, reefer, flatbed and step deck, power only, box truck and hotshot, including new MC authorities.{{equipmentLine}}\n\nCall or text us back at {{myPhone}}, or just reply to this email.\n\nThanks,",
  },
  {
    id: "t-grow",
    name: "Grow without office work",
    builtIn: true,
    subject: "Grow {{company}} without hiring an office",
    body: "Hi {{first}},\n\nI came across {{company}} and saw you're running {{trucksText}}. If you're thinking about adding trucks{{where}}, I'm {{dispatcher}} at {{dispatcherCompany}} and we can handle the load-finding and back office, so the next truck doesn't mean more admin for you.\n\nWhat we handle for you:\n- Finding loads and negotiating rates with brokers, instead of taking the posted rate\n- Broker setup packets, COIs, rate confirmations, invoices and BOLs\n- Clean paperwork to your factoring company, plus chasing detention, layover and TONU\n\nYou approve every load before it moves, so there is no forced dispatch. Brokers or your factoring company pay you directly, and we never touch your freight money.\n\nWe work with dry van, reefer, flatbed and step deck, power only, box truck and hotshot, including new MC authorities.{{equipmentLine}}\n\nOpen to talking? Call or text us back at {{myPhone}}, or just reply to this email.\n\nThanks,",
  },
  {
    id: "t-breakup",
    name: "Break-up",
    builtIn: true,
    subject: "Should I close your file, {{first}}?",
    body: "Hi {{first}},\n\nI've reached out a few times about dispatching for {{company}} ({{trucksText}}) and haven't heard back, so I'll assume the timing isn't right and close your file. We're still here if that changes: loads, rate negotiation and paperwork, and you approve every load.\n\nIf you'd like to pick this back up, call or text us back at {{myPhone}}, or just reply to this email.\n\nWishing {{company}} a strong season.\n\nThanks,",
  },
  {
    id: "t-notint",
    name: "Not interested / door open",
    builtIn: true,
    subject: "No problem, {{first}}",
    body: "Hi {{first}},\n\nUnderstood, thanks for letting me know. I'm {{dispatcher}} at {{dispatcherCompany}}, and if you ever want a second set of eyes on rates, help covering {{trucksText}}, or paperwork chased for {{company}}, my door is open. You approve every load, and we never touch your freight money.\n\nCall or text us back at {{myPhone}}, or just reply to this email.\n\nThanks,",
  },
];

const D = (
  day: number,
  call: boolean,
  email: boolean,
  templateId: string | null,
  extra: Partial<SeqStep> = {},
): SeqStep => ({
  day,
  call,
  email,
  text: false,
  templateId,
  talkTrack: call
    ? "Intro: who you are, why you're calling, ask about open trucks / lanes."
    : "",
  ...extra,
});

export const PRESET_SEQUENCES: Sequence[] = [
  {
    id: "seq-14",
    name: "14-day call + email",
    countWeekends: false,
    showTalkTrack: true,
    steps: [
      D(1, true, true, "t-intro"),
      D(4, true, true, "t-cover"),
      D(7, true, true, "t-brokers"),
      D(10, true, true, "t-paperwork"),
      D(13, true, true, "t-answers"),
      D(14, false, true, "t-breakup", { breakup: true }),
    ],
  },
  {
    id: "seq-7",
    name: "7-day call + email",
    countWeekends: false,
    showTalkTrack: true,
    steps: [
      D(1, true, true, "t-intro"),
      D(3, true, true, "t-cover"),
      D(5, true, true, "t-brokers"),
      D(7, false, true, "t-breakup", { breakup: true }),
    ],
  },
  {
    id: "seq-email",
    name: "Email only",
    countWeekends: false,
    showTalkTrack: false,
    steps: [
      D(1, false, true, "t-intro"),
      D(3, false, true, "t-miles"),
      D(6, false, true, "t-brokers"),
      D(9, false, true, "t-grow"),
      D(12, false, true, "t-breakup", { breakup: true }),
    ],
  },
  {
    id: "seq-call",
    name: "Call only",
    countWeekends: false,
    showTalkTrack: true,
    steps: [
      D(1, true, false, null),
      D(3, true, false, null),
      D(6, true, false, null),
      D(10, true, false, null),
    ],
  },
];
