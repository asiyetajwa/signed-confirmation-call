// The confirmation conversation. It holds the only copy of the details, renders every read-back from them, and
// approves only on an explicit yes to a read-back the caller heard to the end.

import { type Action, type Details, type Field, type Lang, fieldName, readBack, sayField } from './action.ts';
import type { Reading } from './understand.ts';

export interface Turn {
  who: 'agent' | 'caller';
  text: string;
  at: number; // ms since the call started
  heard?: string; // for an agent turn the caller cut off: the part played before they spoke
  lang?: Lang;
}

export interface Correction { field: Field; from: string; to: string; said: string }

export type Outcome = 'open' | 'confirmed' | 'cancelled' | 'unconfirmed';

const T = {
  en: {
    intro: (a: Action) => `Hi, this is the confirmation line. Before ${a.requester} releases a ${a.kind}, I need you to confirm it. `,
    ask: ' Is every detail correct?',
    changed: (c: string[][]) => `Got it, ${c.map(([f, v]) => `the ${f} is now ${v}`).join(' and ')}. So that's: `,
    approve: ' Shall I approve it?',
    done: 'Confirmed. I am sending your signed receipt by text message now. Goodbye.',
    which: 'Which detail is wrong: the payee, the amount, the date, or the account?',
    finish: 'Before I approve anything, let me finish so you have heard every detail. ',
    hedge: 'I need a clear yes or no before I can approve a payment. ',
    unclear: 'Sorry, I did not catch that. ',
    refused: 'I want to be sure I heard you right. Please say the new value again. ',
    stop: 'Understood. I have cancelled it, and nothing will be paid. Goodbye.',
    giveup: 'I could not get a clear confirmation, so nothing will be paid. Goodbye.',
  },
  es: {
    intro: (a: Action) => `Hola, le habla la línea de confirmación. Necesito que confirme un pago antes de liberarlo. `,
    ask: ' ¿Son correctos todos los datos?',
    changed: (c: string[][]) => `Entendido, ${c.map(([f, v]) => `${f}: ${v}`).join(' y ')}. Entonces queda así: `,
    approve: ' ¿Lo apruebo?',
    done: 'Confirmado. Le envío ahora el recibo firmado por mensaje de texto. Adiós.',
    which: '¿Qué dato es incorrecto: el beneficiario, el importe, la fecha o la cuenta?',
    finish: 'Antes de aprobar nada, déjeme terminar para que escuche todos los datos. ',
    hedge: 'Necesito un sí o un no claro antes de aprobar un pago. ',
    unclear: 'Perdone, no le he entendido. ',
    refused: 'Quiero estar seguro de haberle oído bien. Repita el nuevo dato, por favor. ',
    stop: 'Entendido. Lo he cancelado y no se pagará nada. Adiós.',
    giveup: 'No he podido obtener una confirmación clara, así que no se pagará nada. Adiós.',
  },
};

export class Confirmation {
  readonly action: Action;
  details: Details;
  lang: Lang = 'en';
  transcript: Turn[] = [];
  corrections: Correction[] = [];
  outcome: Outcome = 'open';
  refusedEdits = 0;
  private misses = 0;
  private lastReadBack = ''; // the read-back text the caller is answering
  private lastReadBackOf = ''; // the details it carried, so a language switch does not void it
  private heardLastReadBack = false; // whether it played to the end
  private readonly t0: number;
  private readonly now: () => number;

  constructor(action: Action, now: () => number = Date.now) {
    this.action = action;
    this.details = { ...action.details };
    this.now = now;
    this.t0 = now();
  }

  private at() { return this.now() - this.t0; }

  // The opening line, played as Conversation Relay's welcome greeting so the confirmation starts with no menu.
  opening(): string {
    const rb = readBack(this.action, this.details, this.lang);
    return this.agent(T[this.lang].intro(this.action) + rb + T[this.lang].ask, rb);
  }

  private agent(text: string, readBackText?: string): string {
    this.transcript.push({ who: 'agent', text, at: this.at(), lang: this.lang });
    if (readBackText) {
      this.lastReadBack = readBackText;
      this.lastReadBackOf = JSON.stringify(this.details);
      this.heardLastReadBack = true;
    }
    return text;
  }

  // Conversation Relay reports that the caller spoke over the agent: record what they actually heard.
  interrupted(heard: string) {
    const last = [...this.transcript].reverse().find((x) => x.who === 'agent');
    if (!last) return;
    last.heard = heard;
    const rb = this.lastReadBack;
    if (rb && last.text.includes(rb)) {
      const startOfRb = last.text.indexOf(rb);
      if (heard.length < startOfRb + rb.length) this.heardLastReadBack = false;
    }
  }

  // One caller turn in, one agent reply out. `end` says the call should close after the reply.
  reply(said: string, r: Reading): { say: string; end: boolean; langChanged: boolean } {
    this.transcript.push({ who: 'caller', text: said, at: this.at(), lang: r.lang });
    const langChanged = r.lang !== this.lang;
    this.lang = r.lang;
    const tx = T[this.lang];
    const rb = () => readBack(this.action, this.details, this.lang);
    if (this.outcome !== 'open') return { say: '', end: true, langChanged };
    this.refusedEdits += r.refused.length;

    switch (r.intent) {
      case 'stop':
        this.outcome = 'cancelled';
        return { say: this.agent(tx.stop), end: true, langChanged };
      case 'correct': {
        const parts: string[][] = [];
        for (const [f, v] of Object.entries(r.edits) as [Field, never][]) {
          const from = sayField(f, this.details, this.lang);
          this.details = { ...this.details, [f]: v };
          const to = sayField(f, this.details, this.lang);
          this.corrections.push({ field: f, from, to, said });
          parts.push([fieldName(f, this.lang), to]);
        }
        this.misses = 0;
        const text = tx.changed(parts) + rb() + tx.approve;
        return { say: this.agent(text, rb()), end: false, langChanged };
      }
      case 'yes':
        if (!this.heardLastReadBack || this.lastReadBackOf !== JSON.stringify(this.details)) {
          return { say: this.agent(tx.finish + rb() + tx.approve, rb()), end: false, langChanged };
        }
        this.outcome = 'confirmed';
        return { say: this.agent(tx.done), end: true, langChanged };
      case 'repeat':
        return { say: this.agent(rb() + tx.approve, rb()), end: false, langChanged };
      case 'no':
        this.misses = 0;
        return { say: this.agent(tx.which), end: false, langChanged };
      case 'unclear': {
        this.misses += 1;
        if (this.misses >= 3) {
          this.outcome = 'unconfirmed';
          return { say: this.agent(tx.giveup), end: true, langChanged };
        }
        const lead = r.refused.length ? tx.refused : /(?<![\p{L}\p{N}])(guess|maybe|probably|think|suppose|quizás|tal vez|creo)(?![\p{L}\p{N}])/iu.test(said) ? tx.hedge : tx.unclear;
        return { say: this.agent(lead + rb() + tx.approve, rb()), end: false, langChanged };
      }
    }
  }

  // The call ended (hung up) before an answer.
  hungUp() { if (this.outcome === 'open') this.outcome = 'unconfirmed'; }
}
