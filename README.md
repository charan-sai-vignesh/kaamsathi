# KaamSathi

**Speak your work. KaamSathi remembers the rest.**

A voice-first business assistant for India's independent electricians, plumbers, carpenters, AC technicians and mechanics. The worker talks in Hindi or Hinglish. KaamSathi turns that into customer-linked job records, tracks what is still owed, and shares a summary on WhatsApp.

> "Ramesh ke ghar AC repair kiya. 800 rupaye labour, 250 rupaye gas refill. Abhi 500 diye hain, baaki Friday ko dega."

From that one sentence the app creates a job for Ramesh, splits labour (₹800) from material (₹250), records ₹500 received and ₹550 outstanding, sets Friday as the payment date, and prepares a WhatsApp message. The worker can also ask *"Ramesh ka kitna pending hai?"* or *"Is mahine kitna kamaya?"* and hear the answer back.

## The problem

Independent skilled workers handle 3 to 10 jobs a day, each with different expenses, part-payments and follow-ups. Most track it in memory, phone calls and notebooks. Details get forgotten, dues go uncollected, and time is lost on record-keeping. Typing into an app is hard when your hands are busy or you are on a ladder, so speaking is the main interface here, not an add-on.

## How it works

```
Worker speaks ─▶ Browser records audio ─▶ /api/voice (Next.js server)
                                              │
                                      Gemini: audio ─▶ JSON
                                              │
              ┌───────────────────────────────┼───────────────────────────┐
        Job card in chat            Spoken reply (/api/speak,       Saved to Neon
        + Send to WhatsApp          Sarvam Hindi voice)             Postgres (/api/data)
```

1. The worker taps the mic. The browser records a short clip with `MediaRecorder`.
2. The clip is sent to `/api/voice` together with the saved jobs, so questions can be answered.
3. Gemini listens to the audio, decides the intent (`log_job`, `payment` or `query`) and returns structured JSON plus a short reply in the worker's own language.
4. The app saves the job, updates the pending list and monthly total, and speaks the reply with Sarvam's Hindi voice (the browser voice is the fallback).
5. **Send to WhatsApp** opens WhatsApp with a ready-made record. If the customer's number is saved, it opens that chat.

The browser never calls Gemini, Sarvam or the database directly. Every call goes through the app's own server routes, which hold the secret keys.

### Screens

- **Chat**: a conversation with the assistant. Each logged job appears as a card with a WhatsApp button.
- **Khata**: this month's earnings, total pending, payments due today or overdue, a pending list per customer (save a number, tap **Remind**), and recent jobs.

## Tech stack

| Part | Tool | Key needed |
|---|---|---|
| App and server | Next.js 16, React, TypeScript | No |
| Speech to structured data | Google Gemini API (tries `gemini-3.5-flash`, then three fallback models) | `GEMINI_API_KEY` |
| Spoken replies | Sarvam AI Bulbul v3, browser voice as backup | `SARVAM_API_KEY` |
| Database | Neon Postgres via `pg` | `DATABASE_URL` |
| Sharing | `wa.me` WhatsApp links | None |
| Reminder schedule | Vercel Cron (`vercel.json`, 9:00 AM IST daily) | `CRON_SECRET` |
| Automatic WhatsApp sending | Twilio WhatsApp (built, blocked, see below) | Twilio SID and token |
| Offline cache | `localStorage` | None |

## Project layout

| File | Job |
|---|---|
| `app/page.tsx` | The whole interface: chat, mic, Khata tab |
| `app/api/voice/route.ts` | Sends audio or text to Gemini, falls back across models, returns JSON |
| `app/api/speak/route.ts` | Turns a reply into Hindi audio with Sarvam |
| `app/api/data/route.ts` | Reads and saves jobs and customer phone numbers in Neon |
| `app/api/remind/route.ts` | Sends a reminder through Twilio (rate-limited, 10 per minute per IP) |
| `app/api/cron/reminders/route.ts` | Daily job: finds customers who owe money and are due, sends reminders |
| `lib/db.ts` | Postgres connection; creates the `jobs` and `phones` tables on first use |
| `lib/twilio.ts` | Twilio sending, template-ready |
| `vercel.json` | Schedules the daily reminder job |

## Run it locally

```bash
npm install
cp .env.example .env.local      # then fill in the values
npm run dev                     # open http://localhost:3000 in Chrome and allow the mic
```

Environment variables (see `.env.example`):

```
GEMINI_API_KEY=
SARVAM_API_KEY=
DATABASE_URL=
CRON_SECRET=
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_WHATSAPP_FROM=whatsapp:+14155238886
# TWILIO_CONTENT_SID=    only after an approved template exists
```

Never commit `.env.local`. The `.gitignore` excludes every `.env*` file except `.env.example`.

## Deploy

Deployed on Vercel. Add `GEMINI_API_KEY`, `SARVAM_API_KEY`, `DATABASE_URL` and `CRON_SECRET` as environment variables, then run `vercel --prod`. New Vercel projects start with Vercel Authentication on, so only logged-in team members can open the site until you turn it off under Project Settings, Deployment Protection. The AI routes have no login, so turn protection off only after adding login or a spending limit.

## Current status

| Feature | State |
|---|---|
| Voice and text to job record | Tested through the API |
| Neon save and read | Tested |
| Chat UI, Khata tab, WhatsApp share buttons | Built, typechecks |
| Sarvam spoken replies | Built, API call succeeds |
| Automatic WhatsApp reminders | **Blocked** (see below) |
| User login | Not built |

## Known limitation: automatic WhatsApp reminders

The original plan was for KaamSathi to **send payment reminders on WhatsApp automatically**: a daily job that messages customers who owe money, with no tap from the worker.

That is built (`app/api/cron/reminders`, `lib/twilio.ts`) but does not work today, for these reasons:

- WhatsApp only lets a business start a conversation with a **pre-approved message template**. Twilio reports this as `ContentSid Required`.
- The Twilio account in use is a **trial account**. Trial accounts cannot create or list templates (Twilio error 20003), and the sandbox only reaches phones that have joined it.
- A real sender also needs Meta's approval of the template, which can take a day or more.

**What the app does instead:** **Remind** and **Send to WhatsApp** open WhatsApp with the message already written, and the worker taps send. This is free and needs no template, because the message goes from the worker's own phone.

### To get automatic reminders

1. Upgrade the Twilio account and register a WhatsApp sender (or use Meta's WhatsApp Cloud API directly).
2. Create a template with three variables: `{{1}}` customer, `{{2}}` amount, `{{3}}` date. For example: *"Namaste {{1}} ji, aapka {{2}} baaki hai (date: {{3}}). Kripya payment kar dein."*
3. Wait for approval, then set `TWILIO_CONTENT_SID` to the template's ID (it starts with `HX`).

The code then sends through the template, both from the app and from the daily 9 AM job. The job's Neon-backed logic (who owes money, once per day per customer) is already in place.

## Other limits

- **No login yet.** Each browser gets a random ID that identifies its data. Clearing browser data loses access to it. Phone OTP login is the proper fix.
- **Free tiers.** Gemini and Neon free tiers are rate-limited, which suits a demo. Google's free tier may use inputs to improve its models, so use a paid tier before storing real customer records.
- **Time zones.** Dates use the device's local time in the browser and `Asia/Kolkata` on the server.
- **Model names change.** `gemini-2.5-flash` stopped accepting new keys, so the route tries four models in order.
- **Mic.** Recording needs HTTPS or localhost and a browser that supports `MediaRecorder` (Chrome works best).

## Roadmap

1. Phone OTP login so data belongs to a person, not a browser.
2. Automatic WhatsApp reminders once a paid Twilio or Meta Cloud API sender and an approved template exist.
3. Capture the customer's phone number by voice as part of the job.
4. Regional language support beyond Hindi and Hinglish, with Sarvam speech-to-text if Gemini mishears accents.
