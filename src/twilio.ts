// Twilio plumbing without the SDK: request signatures, TwiML for Conversation Relay, and sending the receipt SMS.

import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Action } from './action.ts';

export function twilioSignature(authToken: string, url: string, params: Record<string, string> = {}): string {
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join('');
  return createHmac('sha1', authToken).update(Buffer.from(data, 'utf8')).digest('base64');
}

export function validSignature(authToken: string, sig: string | undefined, url: string, params: Record<string, string> = {}): boolean {
  if (!sig) return false;
  const want = Buffer.from(twilioSignature(authToken, url, params));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface RelayOptions {
  wsUrl: string;
  actionUrl: string;
  greeting: string;
  action: Action;
  intelligenceService?: string;
}

// The call opens straight into the confirmation: the greeting is the read-back, no menu. English first with Spanish
// configured for a mid-call switch; every language falls back to Twilio's backup speech providers if one fails.
export function relayTwiml(o: RelayOptions): string {
  const attrs: Record<string, string> = {
    url: o.wsUrl,
    welcomeGreeting: o.greeting,
    welcomeGreetingInterruptible: 'speech',
    language: 'en-US',
    ttsProvider: 'ElevenLabs',
    transcriptionProvider: 'Deepgram',
    speechModel: 'nova-3-general',
    turnDetection: 'true',
    interruptible: 'speech',
    interruptSensitivity: 'medium',
    ignoreBackchannel: 'true',
    echoPromptFiltering: 'true',
    hints: o.action.hints.join(','),
    events: 'speaker-events config-updated',
    applicationReconnect: 'true',
  };
  if (o.intelligenceService) attrs.intelligenceService = o.intelligenceService;
  const a = Object.entries(attrs).map(([k, v]) => `${k}="${esc(v)}"`).join(' ');
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect action="${esc(o.actionUrl)}">
    <ConversationRelay ${a}>
      <Language code="en-US" ttsProvider="ElevenLabs" transcriptionProvider="Deepgram" speechModel="nova-3-general"/>
      <Language code="es-ES" ttsProvider="ElevenLabs" transcriptionProvider="Deepgram" speechModel="nova-3-general"/>
      <Failover/>
    </ConversationRelay>
  </Connect>
</Response>`;
}

export async function sendSms(sid: string, token: string, from: string, to: string, body: string): Promise<string> {
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ From: from, To: to, Body: body }),
  });
  const j = (await r.json()) as { sid?: string; message?: string };
  if (!r.ok) throw new Error(`sms ${r.status}: ${j.message ?? ''}`);
  return j.sid ?? '';
}
