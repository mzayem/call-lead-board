// Approximate outbound freight tonnage by origin state (millions of tons, rounded).
// Source: U.S. DOT BTS Freight Analysis Framework (FAF5), rounded and approximate; used for ranking only.
export const FREIGHT_SOURCE = "BTS Freight Analysis Framework (FAF5), approximate outbound tons by state";
export const FREIGHT: Record<string, number> = {
  TX:1900,CA:1000,LA:640,IL:600,OH:600,PA:580,FL:560,IN:520,GA:470,MI:450,NY:400,MO:400,TN:380,NC:380,WI:350,KY:350,AL:340,MN:330,IA:330,OK:330,
  VA:300,NJ:290,KS:290,WA:270,AR:270,CO:250,MS:250,SC:240,NE:230,WV:230,MD:200,AZ:190,UT:170,OR:170,ND:170,WY:160,NM:150,MT:130,SD:110,NV:110,
  ID:100,MA:100,CT:70,NH:40,ME:40,DE:40,HI:30,AK:30,RI:20,VT:20,DC:10,
};
