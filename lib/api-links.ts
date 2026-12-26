// Every outside address the app calls or opens. Change one here and it changes everywhere.
// Safe to import from browser code: addresses only, never keys.

export const API_LINKS = {
  // data.transportation.gov (Socrata)
  census: "https://data.transportation.gov/api/v3/views/az4n-8mr2/query.json",
  authority: "https://data.transportation.gov/api/v3/views/inys-ebih/query.json",
  // FMCSA
  qcMobile: "https://mobile.fmcsa.dot.gov/qc/services/carriers",
  motus: "https://motus.dot.gov/api/carriers",
  // market data
  eiaDiesel: "https://api.eia.gov/v2/petroleum/pri/gnd/data/",
  fredCsv: "https://fred.stlouisfed.org/graph/fredgraph.csv",
};

/** {phone} is 10 digits. */
export const DIAL_LINKS = {
  // used when the dialer setting is "Google Voice"
  googleVoice: "https://voice.google.com/u/2/calls?a=nc,%2B1{phone}",
  // starting value of the "Custom URL" dialer
  customDefault: "https://voice.google.com/u/0/calls?a=nc,%2B1{phone}",
};

/** Starting research links (each browser can edit its own in Settings). {dot}, {mc} and {company} are filled in. */
export const RESEARCH_LINKS = {
  safer: "https://safer.fmcsa.dot.gov/query.asp?searchtype=ANY&query_type=queryCarrierSnapshot&query_param=USDOT&query_string={dot}",
  sms: "https://ai.fmcsa.dot.gov/SMS/Carrier/{dot}/CarrierRegistration.aspx",
  licensing: "https://li-public.fmcsa.dot.gov/LIVIEW/pkg_carrquery.prc_carrlist?n_dotno={dot}",
  google: "https://www.google.com/search?q={company}+trucking",
};
