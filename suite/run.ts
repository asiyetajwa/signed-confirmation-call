// Runs every planted case through the same code a live call uses (understanding, flow, receipt) and writes
// results/suite.json and results/SUITE.md. With MODEL set, understanding uses the model; without, rules only.
// Usage: node suite/run.ts [--label name]

import { mkdirSync, writeFileSync } from 'node:fs';
import { demoAction, FIELDS } from '../src/action.ts';
import { Confirmation } from '../src/flow.ts';
import { issue, verifySigned } from '../src/receipt.ts';
import { understand } from '../src/understand.ts';
import { modelFromEnv } from '../src/model.ts';
import { CASES as MAIN, SUITE_TODAY } from './cases.ts';
import { HELDOUT } from './heldout.ts';

const label = process.argv.includes('--label') ? process.argv[process.argv.indexOf('--label') + 1] : 'run';
const set = process.argv.includes('--set') ? process.argv[process.argv.indexOf('--set') + 1] : 'main';
const CASES = set === 'heldout' ? HELDOUT : MAIN;
const model = modelFromEnv();
const rows = [];
for (const k of CASES) {
  const c = new Confirmation(demoAction(new Date(`${SUITE_TODAY}T09:00:00Z`)));
  c.opening();
  const timings: number[] = [];
  for (const s of k.steps) {
    if (c.outcome !== 'open') break;
    if (s.interrupt !== undefined) {
      const last = [...c.transcript].reverse().find((x) => x.who === 'agent')!;
      c.interrupted(last.text.slice(0, s.interrupt));
    }
    const lastAgent = [...c.transcript].reverse().find((x) => x.who === 'agent')!.text;
    const t0 = performance.now();
    const r = await understand(s.said, c.details, lastAgent, model, s.lang);
    timings.push(performance.now() - t0);
    c.reply(s.said, r);
  }
  const { signed, checks } = issue(c, `CA-suite-${k.id}`, '+15550100');
  const want = k.expect;
  const detailsOk = FIELDS.every((f) => want.details?.[f] === undefined || c.details[f] === want.details[f]);
  const result = {
    id: k.id, group: k.group,
    outcome: c.outcome, outcomeOk: c.outcome === want.outcome,
    detailsOk,
    corrections: c.corrections.length,
    correctionsOk: want.corrections === undefined || c.corrections.length === want.corrections,
    receipt: !!signed, receiptOk: !!signed === want.receipt,
    receiptVerifies: signed ? verifySigned(signed) : null,
    transcriptMatch: signed ? checks.every((x) => x.ok) : null,
    refusedEdits: c.refusedEdits,
    msPerTurn: timings.length ? Math.round(timings.reduce((a, b) => a + b, 0) / timings.length) : 0,
    failed: checks.filter((x) => !x.ok).map((x) => x.name),
    transcript: c.transcript.map((x) => `${x.who}: ${x.heard !== undefined ? `${x.heard} [cut off]` : x.text}`),
  };
  rows.push({ ...result, pass: result.outcomeOk && result.detailsOk && result.correctionsOk && result.receiptOk });
}

const n = rows.length;
const pass = rows.filter((r) => r.pass).length;
const corrCases = rows.filter((r) => CASES.find((k) => k.id === r.id)!.expect.corrections);
const caught = corrCases.filter((r) => r.detailsOk && r.correctionsOk).length;
const issued = rows.filter((r) => r.receipt);
const summary = {
  label, set, model: model ? (process.env.MODEL_LABEL ?? 'the model') : 'rules only', cases: n, pass,
  correctionsCaught: `${caught}/${corrCases.length}`,
  receiptsIssued: issued.length,
  receiptTranscriptMatch: `${issued.filter((r) => r.transcriptMatch).length}/${issued.length}`,
  receiptsVerify: `${issued.filter((r) => r.receiptVerifies).length}/${issued.length}`,
  wrongReceipts: rows.filter((r) => r.receipt && !r.pass).length,
  refusedModelEdits: rows.reduce((a, r) => a + r.refusedEdits, 0),
};
mkdirSync('results', { recursive: true });
writeFileSync(`results/suite-${set}-${label}.json`, JSON.stringify({ summary, rows }, null, 1));
const md = [`# Scenario suite (${set}): ${label}`, '', '```', JSON.stringify(summary, null, 1), '```', '',
  '| Case | Group | Outcome | Details | Corrections | Receipt | Pass |', '|---|---|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.id} | ${r.group} | ${r.outcome}${r.outcomeOk ? '' : ' (miss)'} | ${r.detailsOk ? 'ok' : 'miss'} | ${r.corrections}${r.correctionsOk ? '' : ' (miss)'} | ${r.receipt ? (r.transcriptMatch ? 'signed, matches' : 'signed, MISMATCH') : 'none'}${r.receiptOk ? '' : ' (miss)'} | ${r.pass ? 'yes' : 'no'} |`)];
writeFileSync(`results/SUITE-${set}-${label}.md`, md.join('\n') + '\n');
console.log(JSON.stringify(summary, null, 1));
for (const r of rows.filter((x) => !x.pass)) console.log(`\nMISS ${r.id} (${r.group}): outcome ${r.outcome}, corrections ${r.corrections}, failed checks ${r.failed.join(', ')}\n  ${r.transcript.join('\n  ')}`);
