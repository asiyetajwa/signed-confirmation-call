import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoAction } from '../src/action.ts';
import { Confirmation } from '../src/flow.ts';
import { issue, verifySigned } from '../src/receipt.ts';
import { execFileSync } from 'node:child_process';
import { twilioSignature, validSignature } from '../src/twilio.ts';
import { understand, type ModelClient } from '../src/understand.ts';

const action = () => demoAction(new Date('2027-01-11T09:00:00Z'));

async function call(steps: string[], model: ModelClient | null = null) {
  const c = new Confirmation(action());
  c.opening();
  for (const s of steps) {
    const last = [...c.transcript].reverse().find((x) => x.who === 'agent')!.text;
    c.reply(s, await understand(s, c.details, last, model));
  }
  return c;
}

test('a correction is applied, read back, and signed', async () => {
  const c = await call(['The date is wrong, it is the 19th.', 'Yes.']);
  assert.equal(c.outcome, 'confirmed');
  assert.equal(c.details.date, '2027-01-19');
  const { signed, checks } = issue(c, 'CA1', '+15550100123');
  assert.ok(signed && checks.every((x) => x.ok));
  assert.ok(verifySigned(signed));
  assert.equal(signed.receipt.caller, '********0123');
});

test('a tampered receipt does not verify', async () => {
  const { signed } = issue(await call(['Yes.']), 'CA2', '+15550100');
  assert.ok(signed);
  signed.receipt.details.amount += 1;
  assert.equal(verifySigned(signed), false);
});

test('a value the caller never said is refused, however sure the model is', async () => {
  const liar: ModelClient = { async read() { return { intent: 'correct', edits: { amount: 9_999_900 } }; } };
  const c = await call(['The amount is wrong.'], liar);
  assert.equal(c.details.amount, 485_000);
  assert.equal(c.refusedEdits, 1);
});

test('the model cannot approve: only the caller\'s explicit yes counts', async () => {
  const eager: ModelClient = { async read() { return { intent: 'yes', edits: {} }; } };
  const c = await call(['I suppose that could work.'], eager);
  assert.equal(c.outcome, 'open');
});

test('a yes that cut the read-back short is not an approval', async () => {
  const c = new Confirmation(action());
  const opening = c.opening();
  c.interrupted(opening.slice(0, 80));
  c.reply('Yes.', await understand('Yes.', c.details, opening, null));
  assert.equal(c.outcome, 'open');
  c.reply('Yes.', await understand('Yes.', c.details, '', null));
  assert.equal(c.outcome, 'confirmed');
});

test('no receipt for a cancelled call', async () => {
  const c = await call(['Cancel it.']);
  assert.equal(c.outcome, 'cancelled');
  assert.equal(issue(c, 'CA3', '+1').signed, null);
});

test('Twilio request signature matches an independent HMAC-SHA1 (openssl) and rejects changed parameters', () => {
  const url = 'https://example.com/voice';
  const params = { CallSid: 'CA1234567890ABCDE', From: '+12349013030', To: '+18005551212' };
  const data = url + 'CallSidCA1234567890ABCDEFrom+12349013030To+18005551212';
  const want = execFileSync('sh', ['-c', `printf '%s' "$0" | openssl dgst -sha1 -hmac 12345 -binary | base64`, data]).toString().trim();
  assert.equal(twilioSignature('12345', url, params), want);
  assert.ok(validSignature('12345', want, url, params));
  assert.ok(!validSignature('12345', want, url, { ...params, To: '+18005551213' }));
});
