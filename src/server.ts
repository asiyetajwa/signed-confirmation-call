// HTTP and WebSocket server: Twilio's voice webhook, the Conversation Relay socket, receipts and their verification.
//
// Environment: PUBLIC_HOST (e.g. confirm.example.com), TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_NUMBER,
// RECEIPT_SIGNING_KEY (Ed25519 PKCS#8 PEM, base64), RECEIPT_DIR (a mounted bucket), MODEL and GCP_PROJECT for the
// model leg, INTELLIGENCE_SERVICE for Conversation Intelligence. PORT defaults to 8080.

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { demoAction } from './action.ts';
import { Confirmation } from './flow.ts';
import { modelFromEnv } from './model.ts';
import { issue, publicKeyB64, verifySigned, type Signed } from './receipt.ts';
import { relayTwiml, sendSms, validSignature } from './twilio.ts';
import { understand } from './understand.ts';
import { verifyPage } from './verify-page.ts';

const PORT = Number(process.env.PORT ?? 8080);
const HOST = process.env.PUBLIC_HOST ?? `localhost:${PORT}`;
const SID = process.env.TWILIO_ACCOUNT_SID ?? '';
const TOKEN = process.env.TWILIO_AUTH_TOKEN ?? '';
const NUMBER = process.env.TWILIO_NUMBER ?? '';
const DIR = process.env.RECEIPT_DIR ?? 'receipts';
const model = modelFromEnv();
mkdirSync(DIR, { recursive: true });

interface CallState { conf: Confirmation; from: string; ws?: WebSocket; ended?: boolean }
const calls = new Map<string, CallState>();

function log(event: string, data: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ t: new Date().toISOString(), event, ...data }));
}

async function body(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

function send(res: ServerResponse, status: number, type: string, text: string) {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(text);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `https://${HOST}`);
  try {
    if (req.method === 'POST' && url.pathname === '/voice') {
      const params = Object.fromEntries(new URLSearchParams(await body(req)));
      if (TOKEN && !validSignature(TOKEN, req.headers['x-twilio-signature'] as string, `https://${HOST}/voice`, params)) {
        log('voice.bad_signature');
        return send(res, 403, 'text/plain', 'bad signature');
      }
      const conf = new Confirmation(demoAction());
      calls.set(params.CallSid, { conf, from: params.From ?? '' });
      log('call.start', { call: params.CallSid });
      return send(res, 200, 'text/xml', relayTwiml({
        wsUrl: `wss://${HOST}/relay`, actionUrl: `https://${HOST}/connect-action`, greeting: conf.opening(),
        action: conf.action, intelligenceService: process.env.INTELLIGENCE_SERVICE,
      }));
    }
    if (req.method === 'POST' && url.pathname === '/connect-action') {
      return send(res, 200, 'text/xml', '<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>');
    }
    const m = url.pathname.match(/^\/r\/([A-Za-z0-9_-]{6,40})(\.json)?$/);
    if (req.method === 'GET' && m) {
      const f = join(DIR, `${m[1]}.json`);
      if (!existsSync(f)) return send(res, 404, 'text/plain', 'no such receipt');
      const signed = JSON.parse(readFileSync(f, 'utf8')) as Signed;
      if (m[2]) return send(res, 200, 'application/json', JSON.stringify(signed, null, 1));
      return send(res, 200, 'text/html; charset=utf-8', verifyPage(signed, verifySigned(signed), publicKeyB64()));
    }
    if (req.method === 'GET' && url.pathname === '/key') return send(res, 200, 'text/plain', publicKeyB64());
    if (req.method === 'GET' && url.pathname === '/health') {
      return send(res, 200, 'application/json', JSON.stringify({ ok: true, model: !!model, sms: !!(SID && TOKEN && NUMBER) }));
    }
    if (req.method === 'GET' && url.pathname === '/') {
      return send(res, 200, 'text/html; charset=utf-8', `<!doctype html><meta charset="utf-8"><title>Signed Confirmation Call</title><body style="font:16px system-ui;max-width:40rem;margin:3rem auto;padding:0 1rem"><h1>Signed Confirmation Call</h1><p>Call ${NUMBER || 'the number'} to confirm a payment. Interrupt and correct any detail; you get a signed receipt by text.</p><p>Receipts are signed with Ed25519. Public key: <code style="word-break:break-all">${publicKeyB64()}</code></p></body>`);
    }
    send(res, 404, 'text/plain', 'not found');
  } catch (e) {
    log('http.error', { path: url.pathname, error: String(e) });
    send(res, 500, 'text/plain', 'error');
  }
});

// ---------------------------------------------------------------------------------------------------------------
// Conversation Relay socket

const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, sock, head) => {
  const url = new URL(req.url ?? '/', `https://${HOST}`);
  if (url.pathname !== '/relay') return sock.destroy();
  if (TOKEN && !validSignature(TOKEN, req.headers['x-twilio-signature'] as string, `wss://${HOST}/relay`)) {
    log('relay.bad_signature');
    return sock.destroy();
  }
  wss.handleUpgrade(req, sock, head, (ws) => relay(ws));
});

function speakMs(text: string) { return 1200 + text.length * 70; } // ElevenLabs reads about 14 characters a second

function relay(ws: WebSocket) {
  let call: CallState | undefined;
  let callSid = '';
  let busy = Promise.resolve();
  const out = (m: Record<string, unknown>) => ws.send(JSON.stringify(m));

  ws.on('message', (raw) => {
    const msg = JSON.parse(String(raw)) as Record<string, any>;
    busy = busy.then(() => handle(msg)).catch((e) => log('relay.error', { call: callSid, error: String(e) }));
  });
  ws.on('close', () => { if (call && !call.ended) { call.conf.hungUp(); finish(); } });

  async function handle(msg: Record<string, any>) {
    switch (msg.type) {
      case 'setup': {
        callSid = msg.callSid;
        call = calls.get(callSid);
        if (!call) { // a call that skipped the webhook (or a reconnect after a restart): start fresh
          call = { conf: new Confirmation(demoAction()), from: msg.from ?? '' };
          calls.set(callSid, call);
        }
        call.ws = ws;
        log('relay.setup', { call: callSid, reconnect: msg.connectionType === 'reconnect' });
        return;
      }
      case 'interrupt':
        call?.conf.interrupted(String(msg.utteranceUntilInterrupt ?? ''));
        log('relay.interrupt', { call: callSid, heardMs: msg.durationUntilInterruptMs });
        return;
      case 'prompt': {
        if (!call || !msg.last) return;
        const said = String(msg.voicePrompt ?? '');
        const c = call.conf;
        const lastAgent = [...c.transcript].reverse().find((x) => x.who === 'agent')?.text ?? '';
        const t0 = Date.now();
        const r = await understand(said, c.details, lastAgent, model, msg.lang);
        const { say, end, langChanged } = c.reply(said, r);
        log('turn', { call: callSid, intent: r.intent, by: r.by, edits: Object.keys(r.edits), refused: r.refused, ms: Date.now() - t0 });
        if (langChanged) {
          const code = c.lang === 'es' ? 'es-ES' : 'en-US';
          out({ type: 'language', ttsLanguage: code, transcriptionLanguage: code });
        }
        if (say) out({ type: 'text', token: say, last: true, interruptible: !end });
        if (end) {
          call.ended = true;
          setTimeout(() => { out({ type: 'end', handoffData: JSON.stringify({ outcome: c.outcome }) }); }, speakMs(say));
          await finish();
        } else if (Object.keys(r.edits).length) {
          // Mid-call configuration: steer recognition toward the values now in play.
          out({ type: 'hints', hints: [...new Set([...c.action.hints, c.details.payee, c.details.account])].join(',') });
        }
        return;
      }
      case 'error':
        log('relay.twilio_error', { call: callSid, description: msg.description });
        return;
      default:
        return;
    }
  }

  async function finish() {
    if (!call) return;
    const c = call.conf;
    const { signed, checks } = issue(c, callSid, call.from);
    log('call.end', { call: callSid, outcome: c.outcome, corrections: c.corrections.length, receipt: signed?.receipt.id ?? null, failed: checks.filter((x) => !x.ok).map((x) => x.name) });
    if (!signed) return;
    writeFileSync(join(DIR, `${signed.receipt.id}.json`), JSON.stringify(signed));
    writeFileSync(join(DIR, `${signed.receipt.id}.transcript.json`), JSON.stringify(c.transcript));
    if (SID && TOKEN && NUMBER && call.from) {
      const r = signed.receipt;
      const text = `Signed receipt: ${r.spoken.amount} to ${r.details.payee}, ${r.spoken.date}, ${r.spoken.account}.${r.corrections.length ? ` ${r.corrections.length} correction${r.corrections.length > 1 ? 's' : ''} made on the call.` : ''} Verify: https://${HOST}/r/${r.id}`;
      try { log('sms.sent', { call: callSid, sms: await sendSms(SID, TOKEN, NUMBER, call.from, text) }); }
      catch (e) { log('sms.error', { call: callSid, error: String(e) }); }
    }
  }
}

server.listen(PORT, () => log('listening', { port: PORT, host: HOST, model: !!model }));
