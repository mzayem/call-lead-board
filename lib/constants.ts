export const STAGES = ["prospect","opportunity","qualified","trial","customer","cool_off","disqualified","closed_lost"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABEL: Record<string,string> = { prospect:"Prospect", opportunity:"Opportunity", qualified:"Qualified", trial:"Trial", customer:"Customer", cool_off:"Cool off", disqualified:"Disqualified", closed_lost:"Closed lost" };
export const SCOPES: Record<string,string[]> = {
  accounts: ["prospect","cool_off","disqualified"],
  opportunities: ["opportunity","qualified","trial"],
  closed_lost: ["closed_lost"],
  customers: ["customer"],
};

export const DISPOSITIONS: { code: string; label: string; connect: boolean }[] = [
  { code:"no_answer", label:"No answer", connect:false },
  { code:"lvm", label:"Left voicemail", connect:false },
  { code:"connected", label:"Connected", connect:true },
  { code:"callback", label:"Call back", connect:true },
  { code:"not_interested", label:"Not interested", connect:true },
  { code:"has_dispatcher", label:"Has a dispatcher", connect:true },
  { code:"language_barrier", label:"Language barrier", connect:true },
  { code:"no_vm", label:"Couldn't leave VM", connect:false },
  { code:"after_hours", label:"After hours", connect:false },
  { code:"didnt_go_through", label:"Didn't go through", connect:false },
  { code:"bad_number", label:"Bad number", connect:false },
  { code:"dupe", label:"Duplicate number", connect:false },
  { code:"test_call", label:"Test call", connect:false },
  { code:"dialed", label:"Dialed", connect:false },
  { code:"other", label:"Other", connect:false },
];
export const DISP_LABEL: Record<string,string> = Object.fromEntries(DISPOSITIONS.map(d=>[d.code,d.label]));
export const isConnect = (code?: string|null) => !!DISPOSITIONS.find(d=>d.code===code)?.connect;

export const EQUIPMENT = ["dry_van","reefer","flatbed","step_deck","conestoga","power_only","hotshot","box_truck","cargo_van","car_hauler","lowboy","tanker","dry_bulk","tow","multi_truck","other"] as const;
export const EQUIP_LABEL: Record<string,string> = { dry_van:"Dry van", reefer:"Reefer", flatbed:"Flatbed", step_deck:"Step deck", conestoga:"Conestoga", power_only:"Power only", hotshot:"Hotshot", box_truck:"Box truck", cargo_van:"Cargo van", car_hauler:"Car hauler", lowboy:"Lowboy", tanker:"Tanker", dry_bulk:"Dry bulk", tow:"Tow", multi_truck:"Multi-truck", other:"Other" };

export const AGE_BUCKETS: { key: string; label: string; min: number; max: number }[] = [
  { key:"new", label:"New (<6 mo)", min:0, max:6 },
  { key:"1-3", label:"1–3 mo", min:1, max:3 },
  { key:"6-12", label:"6–12 mo", min:6, max:12 },
  { key:"9-12", label:"Approaching 1 yr (9–12)", min:9, max:12 },
  { key:"12-18", label:"12–18 mo", min:12, max:18 },
  { key:"18-24", label:"18–24 mo", min:18, max:24 },
  { key:"24-36", label:"24–36 mo", min:24, max:36 },
  { key:"36-48", label:"36–48 mo", min:36, max:48 },
  { key:"48-60", label:"48–60 mo", min:48, max:60 },
  { key:"60+", label:"60+ mo", min:60, max:100000 },
];

export const STATE_NAMES: Record<string,string> = {AL:"Alabama",AK:"Alaska",AZ:"Arizona",AR:"Arkansas",CA:"California",CO:"Colorado",CT:"Connecticut",DE:"Delaware",DC:"District of Columbia",FL:"Florida",GA:"Georgia",HI:"Hawaii",ID:"Idaho",IL:"Illinois",IN:"Indiana",IA:"Iowa",KS:"Kansas",KY:"Kentucky",LA:"Louisiana",ME:"Maine",MD:"Maryland",MA:"Massachusetts",MI:"Michigan",MN:"Minnesota",MS:"Mississippi",MO:"Missouri",MT:"Montana",NE:"Nebraska",NV:"Nevada",NH:"New Hampshire",NJ:"New Jersey",NM:"New Mexico",NY:"New York",NC:"North Carolina",ND:"North Dakota",OH:"Ohio",OK:"Oklahoma",OR:"Oregon",PA:"Pennsylvania",RI:"Rhode Island",SC:"South Carolina",SD:"South Dakota",TN:"Tennessee",TX:"Texas",UT:"Utah",VT:"Vermont",VA:"Virginia",WA:"Washington",WV:"West Virginia",WI:"Wisconsin",WY:"Wyoming"};

// primary time zone per state
export const STATE_TZ: Record<string,string> = {
  CT:"EST",DE:"EST",DC:"EST",FL:"EST",GA:"EST",IN:"EST",ME:"EST",MD:"EST",MA:"EST",MI:"EST",NH:"EST",NJ:"EST",NY:"EST",NC:"EST",OH:"EST",PA:"EST",RI:"EST",SC:"EST",VT:"EST",VA:"EST",WV:"EST",KY:"EST",
  AL:"CST",AR:"CST",IL:"CST",IA:"CST",KS:"CST",LA:"CST",MN:"CST",MS:"CST",MO:"CST",NE:"CST",ND:"CST",OK:"CST",SD:"CST",TN:"CST",TX:"CST",WI:"CST",
  AZ:"MST",CO:"MST",ID:"MST",MT:"MST",NM:"MST",UT:"MST",WY:"MST",
  CA:"PST",NV:"PST",OR:"PST",WA:"PST",AK:"AKST",HI:"HST",
};
export const TZ_IANA: Record<string,string> = { EST:"America/New_York", CST:"America/Chicago", MST:"America/Denver", PST:"America/Los_Angeles", AKST:"America/Anchorage", HST:"Pacific/Honolulu" };
export const TZ_LIST = ["EST","CST","MST","PST","AKST","HST"];
