// The action a call confirms, how each detail is spoken, and how a caller's words are read back into a value.
// Values are held as plain data (cents, ISO dates, names) so that what the agent says, what the receipt signs and
// what the transcript check compares are always the same thing.

export type Field = 'payee' | 'amount' | 'date' | 'account';
export const FIELDS: Field[] = ['payee', 'amount', 'date', 'account'];

export interface Details {
  payee: string; // who is paid
  amount: number; // cents
  date: string; // YYYY-MM-DD
  account: string; // last four digits of the paying account
}

export interface Action {
  id: string;
  kind: string; // what is being confirmed, e.g. "supplier payment"
  requester: string; // who asked for it
  details: Details;
  hints: string[]; // words the speech recogniser should expect on this call
}

// The demo action a judge confirms when they dial in. The date is the planted detail: the agent reads back the
// date the request was filed with, and the caller knows the invoice is due the day after.
export function demoAction(today = new Date()): Action {
  const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + 7));
  return {
    id: 'pay-harbor-4412',
    kind: 'supplier payment',
    requester: 'the accounts team',
    details: { payee: 'Harbor Plumbing', amount: 485_000, date: d.toISOString().slice(0, 10), account: '4412' },
    hints: ['Harbor Plumbing', 'Harbour', 'four thousand', 'eight hundred', 'fifty', 'account ending', '4412'],
  };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
  'November', 'December'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre',
  'noviembre', 'diciembre'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

export type Lang = 'en' | 'es';

export function sayAmount(cents: number, lang: Lang = 'en'): string {
  const dollars = Math.floor(cents / 100);
  const rest = cents % 100;
  const whole = dollars.toLocaleString('en-US');
  if (lang === 'es') return rest ? `${whole} dólares con ${rest} centavos` : `${whole} dólares`;
  return rest ? `$${whole}.${String(rest).padStart(2, '0')}` : `$${whole}`;
}

export function sayDate(iso: string, lang: Lang = 'en'): string {
  const d = new Date(`${iso}T12:00:00Z`);
  if (lang === 'es') return `el ${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`;
  return `${DAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function sayAccount(last4: string, lang: Lang = 'en'): string {
  const digits = last4.split('').join(' ');
  return lang === 'es' ? `la cuenta terminada en ${digits}` : `the account ending ${digits}`;
}

export function sayField(f: Field, v: Details, lang: Lang = 'en'): string {
  switch (f) {
    case 'payee': return v.payee;
    case 'amount': return sayAmount(v.amount, lang);
    case 'date': return sayDate(v.date, lang);
    case 'account': return sayAccount(v.account, lang);
  }
}

export function fieldName(f: Field, lang: Lang = 'en'): string {
  const en = { payee: 'payee', amount: 'amount', date: 'payment date', account: 'account' };
  const es = { payee: 'beneficiario', amount: 'importe', date: 'fecha de pago', account: 'cuenta' };
  return (lang === 'es' ? es : en)[f];
}

// The full read-back. Every value in it is rendered from `v`, never from model text.
export function readBack(a: Action, v: Details, lang: Lang = 'en'): string {
  if (lang === 'es') {
    return `Pago a ${v.payee} por ${sayAmount(v.amount, 'es')}, ${sayDate(v.date, 'es')}, desde ${sayAccount(v.account, 'es')}.`;
  }
  return `A payment of ${sayAmount(v.amount)} to ${v.payee}, on ${sayDate(v.date)}, from ${sayAccount(v.account)}.`;
}

// ---------------------------------------------------------------------------------------------------------------
// Reading values out of what the caller said. These are used two ways: as the fallback understanding when the model
// is unavailable, and as the grounding check on every value the model proposes (a value the caller never said is
// refused, however confident the model is).

const UNITS: Record<string, number> = {
  zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  cero: 0, uno: 1, un: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
};
const SCALES: Record<string, number> = { hundred: 100, thousand: 1000, cien: 100, ciento: 100, mil: 1000 };
const HUNDREDS_ES: Record<string, number> = {
  doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500, seiscientos: 600, setecientos: 700,
  ochocientos: 800, novecientos: 900,
};

// Numbers written in words, e.g. "four thousand eight hundred fifty" -> 4850. Returns every number found.
export function wordNumbers(text: string): number[] {
  const out: number[] = [];
  const toks = text.toLowerCase().replace(/-/g, ' ').split(/[^a-záéíóúñ]+/).filter(Boolean);
  let total = 0, cur = 0, seen = false;
  const flush = () => { if (seen) out.push(total + cur); total = 0; cur = 0; seen = false; };
  for (const t of toks) {
    if (t in UNITS) { cur += UNITS[t]; seen = true; }
    else if (t in HUNDREDS_ES) { cur += HUNDREDS_ES[t]; seen = true; }
    else if (t === 'hundred' || t === 'cien' || t === 'ciento') { cur = (cur || 1) * 100; seen = true; }
    else if (t === 'thousand' || t === 'mil') { total += (cur || 1) * 1000; cur = 0; seen = true; }
    else if (t === 'and' || t === 'y') { /* "four thousand and fifty" */ }
    else flush();
  }
  flush();
  return out;
}

// Money amounts in an utterance, in cents.
const MONEY = /\$|dollar|amount|thousand|hundred|importe|dólar|mil\b|cien/i;

export function amountsIn(text: string): number[] {
  const out: number[] = [];
  if (!MONEY.test(text)) return out; // "ten times bigger" is not an amount
  for (const m of text.matchAll(/\$?\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{2}))?/g)) {
    const n = Number(m[1].replace(/,/g, ''));
    if (Number.isFinite(n) && n >= 1) out.push(n * 100 + (m[2] ? Number(m[2]) : 0));
  }
  // Numbers in words count when they are large enough to be an amount or are said as dollars ("two things" is not $2).
  for (const n of wordNumbers(text)) if (n >= 100 || /dollar|dólar/i.test(text)) out.push(n * 100);
  // "forty-eight fifty" said as two pairs
  const pair = text.toLowerCase().match(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[ -]?(one|two|three|four|five|six|seven|eight|nine)?\s+(ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[ -]?(one|two|three|four|five|six|seven|eight|nine)?\b/);
  if (pair) {
    const hi = UNITS[pair[1]] + (pair[2] ? UNITS[pair[2]] : 0);
    const lo = UNITS[pair[3]] + (pair[4] ? UNITS[pair[4]] : 0);
    out.push((hi * 100 + lo) * 100);
  }
  return [...new Set(out)];
}

const ORD: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17,
  eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30, primero: 1,
};

// Days of the month mentioned, e.g. "the 19th", "December nineteenth", "twenty-first".
export function daysIn(text: string): number[] {
  const t = text.toLowerCase().replace(/-/g, ' ');
  const out: number[] = [];
  for (const m of t.matchAll(/(?<![$\d,.])\b(\d{1,2})(?:st|nd|rd|th)?\b(?![,.]?\d)/g)) {
    const n = Number(m[1]);
    const ctx = t.slice(Math.max(0, m.index! - 14), m.index! + m[0].length + 3);
    if (n >= 1 && n <= 31 && /(st|nd|rd|th)\b|the |on |de |el |\b(january|february|march|april|may|june|july|august|september|october|november|december|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/.test(ctx)) out.push(n);
  }
  for (const m of t.matchAll(/\b(?:(twenty|thirty) )?(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|thirtieth|primero)\b/g)) {
    out.push((m[1] ? UNITS[m[1]] : 0) + ORD[m[2]]);
  }
  return [...new Set(out)].filter((n) => n >= 1 && n <= 31);
}

const MONTH_RE = /\b(january|february|march|april|may|june|july|august|september|october|november|december|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/;
export function monthIn(text: string): number | null {
  const m = text.toLowerCase().match(MONTH_RE);
  if (!m) return null;
  const i = MONTHS.findIndex((x) => x.toLowerCase() === m[1]);
  return i >= 0 ? i : MESES.indexOf(m[1]);
}

// Resolve a spoken day to an ISO date near `near`: the same month, or the next month when that day has passed.
export function resolveDay(day: number, near: string, month: number | null = null): string {
  const base = new Date(`${near}T12:00:00Z`);
  let y = base.getUTCFullYear(), mo = month ?? base.getUTCMonth();
  if (month === null && day < base.getUTCDate() - 10) mo += 1;
  if (month !== null && month < base.getUTCMonth() - 6) y += 1;
  const d = new Date(Date.UTC(y, mo, day, 12));
  return d.toISOString().slice(0, 10);
}

export const ACCOUNT = /account|ending|card|cuenta|terminada/i;

// Four-digit account endings, said as digits or digit words ("four four one three").
export function last4sIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\b(\d{4})\b/g)) out.push(m[1]);
  const words = text.toLowerCase().replace(/-/g, ' ').split(/[^a-z]+/).map((w) => (w in UNITS && UNITS[w] < 10 ? String(UNITS[w]) : w === 'double' ? 'x2' : '|'));
  const digits: string[] = [];
  for (let i = 0; i < words.length; i++) {
    if (words[i] === 'x2' && i + 1 < words.length && /^\d$/.test(words[i + 1])) { digits.push(words[i + 1], words[i + 1]); i++; }
    else if (/^\d$/.test(words[i])) digits.push(words[i]);
    else { if (digits.length === 4) out.push(digits.join('')); digits.length = 0; }
  }
  if (digits.length === 4) out.push(digits.join(''));
  // "forty-four thirteen" style
  const n = wordNumbers(text).filter((x) => x >= 1000 && x <= 9999).map(String);
  return [...new Set([...out, ...n])];
}

export function normName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9áéíóúñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

// Whether the caller's words contain the name (allowing British/American spellings the recogniser may pick).
export function nameIn(name: string, text: string): boolean {
  const n = normName(name).replace(/our\b/g, 'or');
  const t = normName(text).replace(/our\b/g, 'or');
  return n.length > 0 && t.includes(n.split(' ')[0]) && n.split(' ').every((w) => w.length < 3 || t.includes(w));
}

// Whether `value` for `field` is grounded in what the caller said: the check every model-proposed edit must pass.
export function grounded(field: Field, value: unknown, said: string, current: Details): boolean {
  switch (field) {
    case 'amount': return typeof value === 'number' && amountsIn(said).includes(value);
    case 'date': {
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const day = Number(value.slice(8, 10));
      if (daysIn(said).includes(day)) return true;
      // relative words: "the day after", "a day later", "tomorrow" relative to the read-back date
      const delta = relativeDays(said);
      if (delta === null) return false;
      const d = new Date(`${current.date}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + delta);
      return d.toISOString().slice(0, 10) === value;
    }
    case 'account': return typeof value === 'string' && ACCOUNT.test(said) && last4sIn(said).includes(value);
    case 'payee': return typeof value === 'string' && nameIn(value, said);
  }
}

export function relativeDays(said: string): number | null {
  const t = said.toLowerCase();
  if (/day after|a day later|one day later|next day|día siguiente|un día después/.test(t)) return 1;
  if (/day before|a day earlier|one day earlier|día anterior|un día antes/.test(t)) return -1;
  const m = t.match(/\b(two|three|2|3|dos|tres) days (later|after|earlier|before)\b/);
  if (m) return (/(two|2|dos)/.test(m[1]) ? 2 : 3) * (/(later|after)/.test(m[2]) ? 1 : -1);
  return null;
}
