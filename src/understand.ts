// Reads what the caller meant. The model proposes; deterministic checks decide:
// - every edited value must be grounded in the caller's own words (action.ts `grounded`), or it is refused;
// - a "yes" only counts when the caller used an explicit affirmative, so the model can never approve a payment.
// When the model is unavailable or slow, the rules below answer on their own.

import {
  type Details, type Field, type Lang, ACCOUNT, FIELDS, amountsIn, daysIn, grounded, last4sIn, monthIn, normName,
  relativeDays, resolveDay,
} from './action.ts';

export type Intent = 'yes' | 'no' | 'correct' | 'repeat' | 'stop' | 'unclear';

export interface Reading {
  intent: Intent;
  edits: Partial<Details>;
  refused: Field[]; // edits the model proposed that the caller never said
  lang: Lang;
  by: 'model' | 'rules';
}

const YES = /(?<![\p{L}\p{N}])(yes|yeah|yep|yup|correct|that'?s (right|correct)|confirm(ed)?|i confirm|go ahead|approved?|do it|sí|si|correcto|confirmo|de acuerdo|adelante)(?![\p{L}\p{N}])/iu;
const HEDGE = /(?<![\p{L}\p{N}])(i guess|maybe|probably|i think( so)?|not sure|kind of|sort of|i suppose|quizás|tal vez|creo que)(?![\p{L}\p{N}])/iu;
const NO = /(?<![\p{L}\p{N}])(no|nope|wrong|not right|incorrect|that'?s not|isn'?t right|incorrecto|está mal)(?![\p{L}\p{N}])/iu;
const STOP = /(?<![\p{L}\p{N}])(cancel|stop|don'?t (pay|send|do)|hold off|abort|hang up|cancela(r)?|detén|no pagues)(?![\p{L}\p{N}])/iu;
const REPEAT = /(?<![\p{L}\p{N}])(repeat|say (that|it) again|come again|what was (that|the)|one more time|pardon|sorry\?|repite|otra vez)(?![\p{L}\p{N}])/iu;
const SPANISH = /(?<![\p{L}\p{N}])(sí|hola|correcto|cuenta|pago|fecha|importe|dólares|el día|cambia|no es|está mal|confirmo|español)(?![\p{L}\p{N}])/iu;

export function detectLang(text: string, hint?: string): Lang {
  if (hint && /^es/i.test(hint)) return 'es';
  if (hint && /^en/i.test(hint)) return SPANISH.test(text) ? 'es' : 'en';
  return SPANISH.test(text) ? 'es' : 'en';
}

export function explicitYes(text: string): boolean {
  return YES.test(text) && !HEDGE.test(text) && !NO.test(text.replace(/\bno (problem|worries)\b/gi, ''));
}

// Rule-based reading: values that differ from the current details are corrections.
export function readByRules(said: string, cur: Details, langHint?: string): Reading {
  const lang = detectLang(said, langHint);
  const edits: Partial<Details> = {};
  const amounts = amountsIn(said).filter((a) => a !== cur.amount && a >= 100);
  if (amounts.length) edits.amount = amounts[0];
  const curDay = Number(cur.date.slice(8, 10));
  const days = daysIn(said).filter((d) => d !== curDay);
  const accts = ACCOUNT.test(said) ? last4sIn(said).filter((a) => a !== cur.account && !amounts.includes(Number(a) * 100)) : [];
  if (accts.length) edits.account = accts[accts.length - 1];
  if (days.length && !(accts.length && accts.some((a) => a.includes(String(days[0]))))) {
    edits.date = resolveDay(days[days.length - 1], cur.date, monthIn(said));
  } else {
    const rel = relativeDays(said);
    if (rel !== null) {
      const d = new Date(`${cur.date}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + rel);
      edits.date = d.toISOString().slice(0, 10);
    }
  }
  const pm = said.match(/(?:payee (?:is|should be)|pay(?:ment)? (?:goes )?to|it'?s|should be|the name is|se llama|es para)\s+([A-Za-zÁÉÍÓÚáéíóúñ&' ]{3,40}?)(?:,|\.|\bnot\b|\bno\b|$)/i);
  const same = (a: string, b: string) => normName(a).replace(/our\b/g, 'or') === normName(b).replace(/our\b/g, 'or');
  if (pm && /plumb|ltd|inc|llc|co\b|services|supply|group|& /i.test(pm[1]) && !same(cur.payee, pm[1].trim())) {
    edits.payee = pm[1].trim().replace(/\b\w/g, (c) => c.toUpperCase());
  }
  const hasEdits = Object.keys(edits).length > 0;
  let intent: Intent;
  if (STOP.test(said)) intent = 'stop';
  else if (hasEdits) intent = 'correct';
  else if (REPEAT.test(said)) intent = 'repeat';
  else if (explicitYes(said)) intent = 'yes';
  else if (NO.test(said)) intent = 'no';
  else intent = 'unclear';
  return { intent, edits: hasEdits ? edits : {}, refused: [], lang, by: 'rules' };
}

export interface ModelClient {
  read(said: string, cur: Details, lastSpoken: string, lang: Lang): Promise<{
    intent: Intent; edits: Partial<Details>; lang?: Lang;
  }>;
}

// Model first, checked against the caller's words; rules when the model fails or does not answer in time.
export async function understand(
  said: string, cur: Details, lastSpoken: string, model: ModelClient | null, langHint?: string, timeoutMs = 2500,
): Promise<Reading> {
  const rules = readByRules(said, cur, langHint);
  if (!model) return rules;
  let raw: Awaited<ReturnType<ModelClient['read']>>;
  try {
    raw = await Promise.race([
      model.read(said, cur, lastSpoken, rules.lang),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('model timeout')), timeoutMs)),
    ]);
  } catch {
    return rules;
  }
  const edits: Partial<Details> = {};
  const refused: Field[] = [];
  for (const f of FIELDS) {
    const v = raw.edits?.[f];
    if (v === undefined || v === null || v === cur[f]) continue;
    if (grounded(f, v, said, cur)) (edits as Record<string, unknown>)[f] = v;
    else refused.push(f);
  }
  // Rules found a grounded change the model missed: keep it (both are checked against the caller's words).
  for (const f of FIELDS) if (!(f in edits) && f in rules.edits && !refused.includes(f)) (edits as Record<string, unknown>)[f] = rules.edits[f];
  let intent: Intent = raw.intent;
  if (Object.keys(edits).length) intent = intent === 'stop' ? 'stop' : 'correct';
  else if (intent === 'correct') intent = refused.length ? 'unclear' : 'no';
  // Money only moves on the caller's own explicit yes, never on the model's reading alone.
  if (intent === 'yes' && !explicitYes(said)) intent = 'unclear';
  if (intent !== 'yes' && rules.intent === 'stop') intent = 'stop';
  return { intent, edits, refused, lang: raw.lang ?? rules.lang, by: 'model' };
}
