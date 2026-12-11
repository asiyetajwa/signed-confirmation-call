// The signed receipt: exactly what was confirmed, the corrections made on the way, and when. It is only issued when
// the transcript backs it: the last read-back the caller heard in full carries every signed value, and the caller's
// last word was an explicit yes to it. Ed25519 (node:crypto), canonical JSON, public verification.

import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, verify,
  type KeyObject } from 'node:crypto';
import { FIELDS, sayField, type Details, type Lang } from './action.ts';
import type { Confirmation, Correction, Turn } from './flow.ts';
import { explicitYes } from './understand.ts';

export interface Receipt {
  v: 1;
  id: string;
  action: { id: string; kind: string };
  details: Details; // as confirmed
  spoken: Record<string, string>; // each detail as the agent read it back
  lang: Lang;
  corrections: Pick<Correction, 'field' | 'from' | 'to'>[];
  callSid: string;
  caller: string; // masked
  confirmedAt: string;
  transcriptSha256: string;
}

export interface Signed { receipt: Receipt; sig: string; key: string }

export interface Check { name: string; ok: boolean; detail: string }

let key: KeyObject | null = null;
export function signingKey(): KeyObject {
  if (key) return key;
  const pem = process.env.RECEIPT_SIGNING_KEY;
  if (pem) key = createPrivateKey(pem.includes('BEGIN') ? pem : Buffer.from(pem, 'base64').toString());
  else key = generateKeyPairSync('ed25519').privateKey; // development only: receipts from it verify until restart
  return key;
}

export function publicKeyB64(): string {
  return createPublicKey(signingKey()).export({ type: 'spki', format: 'der' }).toString('base64url');
}

export function canonical(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(canonical).join(',')}]`;
  if (x && typeof x === 'object') {
    return `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${canonical((x as Record<string, unknown>)[k])}`).join(',')}}`;
  }
  return JSON.stringify(x);
}

export function transcriptHash(t: Turn[]): string {
  return createHash('sha256').update(canonical(t.map(({ who, text, heard }) => ({ who, text, heard: heard ?? null })))).digest('hex');
}

export function mask(num: string): string {
  return num.length > 4 ? `${'*'.repeat(Math.max(0, num.length - 4))}${num.slice(-4)}` : num;
}

// The receipt must say what the call said. Returns each check; the receipt is issued only when all pass.
export function checkAgainstTranscript(c: Confirmation): Check[] {
  const t = c.transcript;
  const lastCaller = [...t].reverse().find((x) => x.who === 'caller');
  const idxYes = lastCaller ? t.lastIndexOf(lastCaller) : -1;
  const readBacks = t.slice(0, Math.max(0, idxYes)).filter((x) => x.who === 'agent');
  const lastRb = readBacks[readBacks.length - 1];
  const checks: Check[] = [];
  checks.push({ name: 'explicit yes', ok: !!lastCaller && explicitYes(lastCaller.text), detail: lastCaller?.text ?? 'no caller turn' });
  const heardText = lastRb ? (lastRb.heard ?? lastRb.text) : '';
  checks.push({ name: 'read-back heard in full', ok: !!lastRb && lastRb.heard === undefined, detail: lastRb?.heard === undefined ? 'played to the end' : `cut off after: ${lastRb?.heard}` });
  for (const f of FIELDS) {
    const v = sayField(f, c.details, lastRb?.lang ?? c.lang);
    checks.push({ name: `${f} read back before the yes`, ok: heardText.includes(v), detail: v });
  }
  for (const k of c.corrections) {
    const after = t.findIndex((x) => x.who === 'caller' && x.text === k.said);
    const ok = after >= 0 && t.slice(after + 1).some((x) => x.who === 'agent' && x.text.includes(k.to));
    checks.push({ name: `correction to ${k.field} read back`, ok, detail: `${k.from} -> ${k.to}` });
  }
  return checks;
}

export function issue(c: Confirmation, callSid: string, caller: string): { signed: Signed | null; checks: Check[] } {
  const checks = checkAgainstTranscript(c);
  if (c.outcome !== 'confirmed' || !checks.every((x) => x.ok)) return { signed: null, checks };
  // Spoken forms in the language of the read-back the caller said yes to.
  const t = c.transcript;
  let yesAt = t.length - 1;
  while (yesAt >= 0 && t[yesAt].who !== 'caller') yesAt--;
  const lastRb = t.slice(0, Math.max(0, yesAt)).reverse().find((x) => x.who === 'agent');
  const lang = lastRb?.lang ?? c.lang;
  const receipt: Receipt = {
    v: 1,
    id: randomBytes(9).toString('base64url'),
    action: { id: c.action.id, kind: c.action.kind },
    details: c.details,
    spoken: Object.fromEntries(FIELDS.map((f) => [f, sayField(f, c.details, lang)])),
    lang,
    corrections: c.corrections.map(({ field, from, to }) => ({ field, from, to })),
    callSid,
    caller: mask(caller),
    confirmedAt: new Date().toISOString(),
    transcriptSha256: transcriptHash(c.transcript),
  };
  const sig = sign(null, Buffer.from(canonical(receipt)), signingKey()).toString('base64url');
  return { signed: { receipt, sig, key: publicKeyB64() }, checks };
}

export function verifySigned(s: Signed): boolean {
  try {
    const pub = createPublicKey({ key: Buffer.from(s.key, 'base64url'), format: 'der', type: 'spki' });
    return verify(null, Buffer.from(canonical(s.receipt)), pub, Buffer.from(s.sig, 'base64url'));
  } catch {
    return false;
  }
}
