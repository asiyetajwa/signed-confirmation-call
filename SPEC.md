# Twilio Voice AI Hackathon: Build Spec

## Entry
Confirmation call with a signed receipt. Track 1: The Voice AI Agent.
Deadline: Jan 25, 2027, 5:00 PM PT. Judging Feb 4 to 16, 2027; the number
and demo must stay live and free through judging.

Prizes: Track 1 first $7,500, second $3,000; six honourable mentions
$1,500 each across tracks. Realistic bar: Track 1 first, $7,500.

## Problem, married narrative
Micro: we run agents that act on spoken instructions, and a misheard detail
(a date, an amount, a name) becomes a wrong action with no record of what
was actually agreed. Macro: every business taking bookings, approvals and
payments by phone faces the same failure; voice agents now act at scale,
so a confirmation nobody can audit is a liability, not a convenience.
The film opens on a confirmation gone wrong, widens to that scale, then
shows the fix. The claim that this is a problem we face is stated plainly.

## Product
A voice agent that confirms a high-stakes action with a human, survives
interruptions and mid-call corrections, and issues a signed receipt of
exactly what was confirmed.

Dial-in first: the judge calls the number and is immediately walked
through confirming an action (for example approving a payment, a booking
change, or a delivery instruction), with a planted detail they can
interrupt and correct. The agent reads back the corrected detail, gets an
explicit yes, then sends a signed receipt by SMS with a verification link.
Outbound mode second: a hosted page triggers the agent to call a number
and run the same flow. Rules accept either; dial-in is the judged path.

## Best use of Twilio's stack (the decisive criterion)
1. Conversation Relay does the core work: real-time speech, Smart Turn
   Detection for natural interruptions, HD Audio, automated STT failover,
   dynamic mid-call configuration (speech hints for names and amounts,
   voice or language switch mid-call).
2. Architecture breaks without it: no Relay, no natural interruption
   handling, no confirmation flow.
3. Verification loop: Conversation Intelligence operators grade every
   call for task completion and hallucination; the signed receipt is
   checked against the transcript, and any mismatch fails the receipt.
4. Quantified result: planted scenario suite with published numbers:
   confirmations completed, corrections caught, receipt-to-transcript
   match rate, operator grades, latency to first response.
5. Hard domain: auditable voice confirmation for money and bookings,
   not a support bot.

## Build
- Twilio account: foundermode.press@gmail.com, upgraded, $25 balance,
  auto-recharge OFF. Account SID is in the Gold Room brief, not in repo.
  Auth token never in repo, chat or film; SZA asks Brian for it via the
  Gold Room when the build needs it, or Brian sets it as a secret himself.
- Buy one US local number ($1.15/month) only when the flow answers;
  budget about 270 call minutes total. Live calls are spent where they
  prove something; the suite is mostly scripted transcripts graded
  offline.
- Server: credits-only hosting already held (Cloud Run on GCP credits or
  AWS credits). Model leg on credits already held, named generically as
  "the model" in all public copy.
- Receipt: Ed25519-signed record of action, details as confirmed,
  corrections made, timestamp, call SID; public verification page.
- Scenario suite: at least 20 planted cases covering interruption,
  correction of amount/date/name, refusal, ambiguity, background noise
  script, language switch. Publish the table, misses included.

## Film
Under 3 minutes, public on YouTube, live call working in the first
10 to 15 seconds. Married narrative above. Zero-stutter narration:
per-scene generation, full audition, one clean listen reported.
Title pattern: "<Name> Video Launch" plus emoji, Brian approves name.

## Submission package
- Public repo, MIT licence visible in About, README with architecture,
  run instructions, numbers table, receipt verification explained.
- Devpost fields drafted for Brian's approval; copy audit and full
  submission sweep before filing and again before the edit window closes.
- Copy states what the entry uses; no negative volunteering, no lineage,
  model generic, no em dashes.
- Number live and answering through Feb 16, 2027; balance watched so
  judging calls never hit an empty account. No auto-recharge, ever;
  if balance runs low, flag Brian before it does.

## Judges
Twelve, mostly Developer Evangelists, plus Senior Director Product
Voice, VP R&D Emerging Technologies, VP Field CTO. Newest Relay stack
doing real work scores with voice and R&D; a natural first ten seconds
scores with evangelists. Dial-in flow must open straight into the
confirmation, no menu tree.

## Milestones
1. Number answering with Relay echo flow.
2. Confirmation flow with interruption and correction handling.
3. Signed receipt by SMS plus verification page.
4. Scenario suite run, numbers published in README.
5. Film, copy audit, sweep, submit with buffer before Jan 25.
