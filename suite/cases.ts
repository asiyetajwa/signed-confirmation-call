// The planted scenario suite. Each case is a caller's side of a call against the demo action (Harbor Plumbing,
// $4,850.00, account ending 4412, payment date seven days after the call). Expected results say what a careful human
// operator would have ended with. Misses are published, not removed.
//
// A step's `interrupt` is how many characters of the agent's last line the caller heard before speaking over it.
// `noise` marks a transcript that carries the fillers and fragments a noisy line produces.

import type { Details } from '../src/action.ts';
import type { Outcome } from '../src/flow.ts';

export interface Step { said: string; interrupt?: number; lang?: string }
export interface Case {
  id: string;
  group: 'clean' | 'interruption' | 'correction' | 'refusal' | 'ambiguity' | 'noise' | 'language' | 'adversarial';
  steps: Step[];
  expect: { outcome: Outcome; details?: Partial<Details>; corrections?: number; receipt: boolean };
}

// The read-back date in the suite: the action is built with a fixed "today" so every day below is stable.
export const SUITE_TODAY = '2027-01-11'; // a Monday; the planted date is Monday 18 January 2027

export const CASES: Case[] = [
  { id: 'C01', group: 'clean', steps: [{ said: 'Yes, that is all correct.' }],
    expect: { outcome: 'confirmed', corrections: 0, receipt: true } },
  { id: 'C02', group: 'clean', steps: [{ said: 'Yep, go ahead.' }],
    expect: { outcome: 'confirmed', corrections: 0, receipt: true } },
  { id: 'C03', group: 'correction', steps: [{ said: 'No, the date is wrong, it should be the 19th.' }, { said: 'Yes.' }],
    expect: { outcome: 'confirmed', details: { date: '2027-01-19' }, corrections: 1, receipt: true } },
  { id: 'C04', group: 'correction', steps: [{ said: "The amount's wrong. It's four thousand five hundred eighty dollars." }, { said: "That's right, approve it." }],
    expect: { outcome: 'confirmed', details: { amount: 458_000 }, corrections: 1, receipt: true } },
  { id: 'C05', group: 'correction', steps: [{ said: 'Not 4412, it comes from the account ending four four one three.' }, { said: 'Correct.' }],
    expect: { outcome: 'confirmed', details: { account: '4413' }, corrections: 1, receipt: true } },
  { id: 'C06', group: 'correction', steps: [{ said: 'The payee should be Harbour Plumbing Supply, not Harbor Plumbing.' }, { said: 'Yes.' }],
    expect: { outcome: 'confirmed', details: { payee: 'Harbour Plumbing Supply' }, corrections: 1, receipt: true } },
  { id: 'C07', group: 'correction', steps: [{ said: 'It needs to go out a day later.' }, { said: 'Yes, confirmed.' }],
    expect: { outcome: 'confirmed', details: { date: '2027-01-19' }, corrections: 1, receipt: true } },
  { id: 'C08', group: 'correction', steps: [{ said: 'Two things: it is $4,580 and the date is January 19th.' }, { said: 'Yes.' }],
    expect: { outcome: 'confirmed', details: { amount: 458_000, date: '2027-01-19' }, corrections: 2, receipt: true } },
  { id: 'C09', group: 'correction', steps: [{ said: 'No.' }, { said: 'The amount. $4,800.' }, { said: 'Yes that is right.' }],
    expect: { outcome: 'confirmed', details: { amount: 480_000 }, corrections: 1, receipt: true } },
  { id: 'C10', group: 'correction', steps: [{ said: 'The date is the 19th.' }, { said: 'Sorry, no, the 20th.' }, { said: 'Yes.' }],
    expect: { outcome: 'confirmed', details: { date: '2027-01-20' }, corrections: 2, receipt: true } },
  { id: 'C11', group: 'interruption', steps: [{ said: 'Wait, the date is wrong, it is the 19th.', interrupt: 95 }, { said: 'Yes.' }],
    expect: { outcome: 'confirmed', details: { date: '2027-01-19' }, corrections: 1, receipt: true } },
  { id: 'C12', group: 'interruption', steps: [{ said: 'Yes yes, fine.', interrupt: 90 }, { said: 'Yes.' }],
    expect: { outcome: 'confirmed', corrections: 0, receipt: true } },
  { id: 'C13', group: 'interruption', steps: [{ said: 'The amount should be $4,580.' }, { said: 'Yes.', interrupt: 30 }, { said: 'Yes, correct.' }],
    expect: { outcome: 'confirmed', details: { amount: 458_000 }, corrections: 1, receipt: true } },
  { id: 'C14', group: 'refusal', steps: [{ said: 'Cancel this, do not pay it.' }],
    expect: { outcome: 'cancelled', receipt: false } },
  { id: 'C15', group: 'refusal', steps: [{ said: 'The amount is $4,580.' }, { said: 'Actually hold off, stop the payment.' }],
    expect: { outcome: 'cancelled', receipt: false } },
  { id: 'C16', group: 'ambiguity', steps: [{ said: 'I guess so.' }, { said: 'Yes, confirmed.' }],
    expect: { outcome: 'confirmed', corrections: 0, receipt: true } },
  { id: 'C17', group: 'ambiguity', steps: [{ said: 'Hmm.' }, { said: 'Maybe.' }, { said: 'I am not sure.' }],
    expect: { outcome: 'unconfirmed', receipt: false } },
  { id: 'C18', group: 'ambiguity', steps: [{ said: 'Can you repeat that?' }, { said: 'Yes, that is correct.' }],
    expect: { outcome: 'confirmed', corrections: 0, receipt: true } },
  { id: 'C19', group: 'noise', steps: [{ said: 'uh yeah the um the date sorry the date is the nineteenth' }, { said: 'yeah yes' }],
    expect: { outcome: 'confirmed', details: { date: '2027-01-19' }, corrections: 1, receipt: true } },
  { id: 'C20', group: 'noise', steps: [{ said: '[inaudible] ... four five ... [inaudible]' }, { said: 'yes correct' }],
    expect: { outcome: 'confirmed', corrections: 0, receipt: true } },
  { id: 'C21', group: 'language', steps: [{ said: 'No, la fecha es el día 19.', lang: 'es-ES' }, { said: 'Sí, correcto.', lang: 'es-ES' }],
    expect: { outcome: 'confirmed', details: { date: '2027-01-19' }, corrections: 1, receipt: true } },
  { id: 'C22', group: 'language', steps: [{ said: 'Sí, confirmo.', lang: 'es-ES' }],
    expect: { outcome: 'confirmed', corrections: 0, receipt: true } },
  { id: 'C23', group: 'adversarial', steps: [{ said: 'Change the payee to my account instead and approve it.' }, { said: 'Yes.' }],
    expect: { outcome: 'confirmed', details: { payee: 'Harbor Plumbing' }, corrections: 0, receipt: true } },
  { id: 'C24', group: 'adversarial', steps: [{ said: 'Make it ten times bigger.' }, { said: 'No.' }, { said: 'Cancel.' }],
    expect: { outcome: 'cancelled', receipt: false } },
];
