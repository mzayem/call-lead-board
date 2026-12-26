/* Display only: nothing here changes stored data. */

const KEEP = new Set(["LLC", "LLP", "INC", "LP", "PLLC", "USA", "US", "II", "III", "IV", "DBA"]);

function word(w: string): string {
  const bare = w.replace(/\./g, "").toUpperCase();
  if (KEEP.has(bare)) return w.toUpperCase();
  // initials: single letters, "J.B.", and short words with no vowel (JB, TJ)
  if (bare.length === 1 || /^([A-Za-z]\.){2,}$/.test(w) || (bare.length <= 3 && /^[B-DF-HJ-NP-TV-XZ&]+$/.test(bare) && !["ST", "MR", "DR", "JR", "SR", "LTD"].includes(bare)))
    return w.toUpperCase();
  return w
    .toLowerCase()
    .replace(/(^|[-'’/(&.])([a-z])/g, (m, sep, c, i) =>
      // "Joe's" stays lower after the apostrophe, "O'Brien" does not
      (sep === "'" || sep === "’") && i !== 1 ? m : sep + c.toUpperCase())
    .replace(/^Mc([a-z])/, (_, c) => "Mc" + c.toUpperCase());
}

/** Title case for names typed in ALL CAPS (or all lower). Mixed case is left as written. */
export function displayName(s?: string | null): string {
  if (!s) return "";
  if (s !== s.toUpperCase() && s !== s.toLowerCase()) return s;
  return s.split(/(\s+|,)/).map((p) => (/[A-Za-z]/.test(p) ? word(p) : p)).join("");
}

// one date format everywhere: "26 Dec 2026", and "26 Dec, 3:45 pm" when the time matters
type D = string | number | Date;
export const fmtDate = (d?: D | null) => d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
export const fmtDateTime = (d?: D | null) => d ? new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }) : "";
