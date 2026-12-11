// The model leg: reads one caller turn into an intent and proposed edits, as JSON. It runs on Vertex AI under the
// service's own identity (the Cloud Run metadata server) or a token from the environment. Its output is only a
// proposal: understand.ts checks every value against the caller's words before the flow uses it.

import type { Details, Lang } from './action.ts';
import type { Intent, ModelClient } from './understand.ts';

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    intent: { type: 'STRING', enum: ['yes', 'no', 'correct', 'repeat', 'stop', 'unclear'] },
    lang: { type: 'STRING', enum: ['en', 'es'] },
    payee: { type: 'STRING', nullable: true },
    amount_cents: { type: 'INTEGER', nullable: true },
    date: { type: 'STRING', nullable: true, description: 'YYYY-MM-DD' },
    account_last4: { type: 'STRING', nullable: true },
  },
  required: ['intent', 'lang'],
};

function instruction(cur: Details, lastSpoken: string, said: string): string {
  return [
    'You read one turn of a phone call in which a caller confirms a payment. Return JSON only.',
    `The agent just said: "${lastSpoken}"`,
    `Current details: payee "${cur.payee}", amount ${cur.amount} cents, date ${cur.date}, account ending ${cur.account}.`,
    `The caller said: "${said}"`,
    'intent: "yes" only if the caller clearly approves the details as read; "correct" if they change one or more',
    'details; "no" if they say something is wrong without giving the new value; "repeat" if they ask to hear it',
    'again; "stop" if they cancel or refuse; otherwise "unclear" (hedges such as "I guess" are unclear).',
    'For "correct", fill only the fields the caller changed, with the value they said (a date as YYYY-MM-DD near the',
    'current date; "a day later" is relative to the current date). Never fill a field the caller did not say.',
    'lang: the language the caller spoke.',
  ].join('\n');
}

let cached: { token: string; until: number } | null = null;
async function accessToken(): Promise<string> {
  if (process.env.GOOGLE_ACCESS_TOKEN) return process.env.GOOGLE_ACCESS_TOKEN;
  if (cached && cached.until > Date.now()) return cached.token;
  const r = await fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', {
    headers: { 'Metadata-Flavor': 'Google' },
  });
  if (!r.ok) throw new Error(`metadata token ${r.status}`);
  const j = (await r.json()) as { access_token: string; expires_in: number };
  cached = { token: j.access_token, until: Date.now() + (j.expires_in - 60) * 1000 };
  return j.access_token;
}

export function modelFromEnv(): ModelClient | null {
  const model = process.env.MODEL;
  const project = process.env.GCP_PROJECT;
  if (!model || !project) return null;
  const loc = process.env.MODEL_LOCATION ?? 'global';
  const host = loc === 'global' ? 'aiplatform.googleapis.com' : `${loc}-aiplatform.googleapis.com`;
  const url = `https://${host}/v1/projects/${project}/locations/${loc}/publishers/google/models/${model}:generateContent`;
  return {
    async read(said, cur, lastSpoken) {
      const r = await fetch(url, {
        method: 'POST',
        headers: { authorization: `Bearer ${await accessToken()}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: instruction(cur, lastSpoken, said) }] }],
          generationConfig: {
            temperature: 0, responseMimeType: 'application/json', responseSchema: SCHEMA,
            thinkingConfig: { thinkingBudget: 0 },
          },
        }),
      });
      if (!r.ok) throw new Error(`model ${r.status}: ${(await r.text()).slice(0, 200)}`);
      const j = (await r.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '{}';
      const o = JSON.parse(text) as {
        intent: Intent; lang?: Lang; payee?: string | null; amount_cents?: number | null; date?: string | null;
        account_last4?: string | null;
      };
      const edits: Partial<Details> = {};
      if (o.payee) edits.payee = o.payee;
      if (typeof o.amount_cents === 'number') edits.amount = o.amount_cents;
      if (o.date) edits.date = o.date;
      if (o.account_last4) edits.account = o.account_last4;
      return { intent: o.intent, edits, lang: o.lang };
    },
  };
}
