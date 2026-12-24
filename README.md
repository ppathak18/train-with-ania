# Train with Ania

A coaching app for Ania and her clients. Works in any phone browser and can be added to the home screen like a normal app.

**Live:** https://ppathak18.github.io/train-with-ania/
**Design preview (sample data):** https://ppathak18.github.io/train-with-ania/preview/

## What's in it (stage 1)

**Clients**
- Join with Ania's invite link or join code, then fill in a short form (goal, height, weight, food preference, injuries, training days)
- Today: next workout, Ania's note, check-in reminder, Ania's latest feedback and messages
- Workout logger: tick off each set with the weight and reps actually done
- Weekly check-in: weight, measurements, energy, sleep, hunger, how well they stuck to the plan, front, side and back photos (private)
- Progress: weight chart, then-and-now photos, measurement changes, personal bests
- Food: send food details (allergies, health, dislikes), then see daily targets and meals with swaps, tick meals, add photos and read Ania's comments
- Live chat with Ania, which catches up on anything missed while the phone was locked or offline
- Open any past check-in to read the feedback or fix a mistake (Ania sees that it changed)
- Profile picture, change password, Show password

**Ania**
- Today: check-ins to review, unread chats, today's workouts, clients who haven't logged in 5+ days, new clients
- Clients: search, active or paused, full profile with progress, workouts, check-ins, private notes, WhatsApp link
- Workout builder: exercises with sets, reps, load, rest and cues; start from any earlier workout; client is messaged automatically; edit an unfinished workout and logged sets stay
- Nutrition: suggested calories and macros to adjust, a meal plan with swaps, meal photos with comments. No plan can be saved before the client has listed allergies and health conditions, very low targets ask for confirmation, and Ania is told when those details change
- Check-in review with photos and change since last week; feedback goes to the client
- Messages inbox and live chat
- Settings: invite link (copy or WhatsApp), change join code, profile picture, password, sign out

## Insights and engagement

- **Client score (0–100)** for every client: workouts done, sets logged, weekly check-in and recent activity over the last 2 weeks, shown as On track, Watch or At risk.
- **"Do these next" for Ania:** who has gone quiet, who is waiting for a reply, check-ins to review, clients with no workout planned, new personal bests, flat weight, low plan adherence. Each has a one-tap action, often with a ready-written message.
- **Clients:** this-week ring, streaks, kg lifted vs last week, "For you" tips, last-time numbers in the workout, rest timer, screen stays awake, finish screen with stats and PBs, 12 achievement badges.
- Icons are the owner's own set in `assets/icons/` (white on transparent; the app colours them).
- Look: near-black, white and green, set in Public Sans (open licence, stored in `assets/fonts/`, nothing loads from Google).

## One-time setup

1. Create a free project at https://supabase.com (pick the region closest to Ania).
2. In **SQL Editor**, paste `supabase/schema.sql`, change `ania@example.com` to Ania's real email and `ANIA2027` to the join code you want, then **Run**.
3. In **Authentication › URL Configuration**, set **Site URL** to `https://ppathak18.github.io/train-with-ania/` and add the same address under **Redirect URLs**.
4. In **Project Settings › API**, copy the **Project URL** and the **anon / publishable key** into `js/config.js`, then push.
5. Ania signs up in the app with her email (no join code needed). Her account becomes the coach account.

If the app was set up earlier, run the newer `supabase/migrations-*.sql` files in order instead (005 adds profile pictures and check-in fixes, 006 the exercise library, 007 weekly programs, 008 phone notifications, 009 nutrition, 010 AI help). Run them before pushing the matching app version.

The anon key is designed to be public. The database rules in `schema.sql` make sure each client sees only their own data and only Ania sees everyone's.

## Coming next

Stage 2: water, steps and habits. Stage 3: payments and renewals, session booking, challenges.

## Tech

Plain HTML, CSS and JavaScript modules (no build step), Supabase for logins, database, photo storage and live chat, hosted on GitHub Pages.

## Releasing

Change every `v=` in `index.html` to a new value before pushing. Phones keep files for up to 10 minutes, and this makes them load one matching set.

## Phone notifications

1. Supabase › Edge Functions: create a function named `push` with the code in `supabase/functions/push/index.ts`, and turn **Verify JWT** off. The database signs its own calls.
2. Run `supabase/migrations-008-notifications.sql` (already part of `schema.sql`). `push_config.url` must be this project's address.
3. The signing keys are made on first use and stay in `push_config`. Don't delete that row: every phone would have to turn notifications on again.

On iPhone, notifications only work once the app is on the Home Screen (iOS 16.4 or newer).

## AI help

Claude drafts client summaries, replies, check-in feedback and workouts for Ania, and estimates calories in extra foods for clients. It only reads the data of clients who allowed it.

1. Run `supabase/migrations-010-ai.sql` (already part of `schema.sql`).
2. Supabase › Edge Functions: create a function named `ai` with the code in `supabase/functions/ai/index.ts`, and turn **Verify JWT** off. The function checks the sign-in itself.
3. Edge Functions › Secrets: add `ANTHROPIC_API_KEY`. Never put the key in the app's files or in this repository.
4. In the Claude Console, set a monthly spend limit. The app also stops at 100 requests a day for Ania and 15 for each client.
