# DebateForge student pilot

Use this guide for the current pilot. The older pitch deck and business plan are historical proposals. Their ₹199 monthly price, recruitment predictions, market estimates and test coverage statements are unsuitable for student invitations.

## Pilot offer

Start with a supervised free practice session. Students can practice an argument, respond to a counterargument and try again after feedback. A score is an automated coaching estimate. It does not verify the truth of a claim, predict selection or measure readiness for a job. Keep scores out of placement decisions.

The app defaults to five free debates per calendar month, ₹49 for 24 hours, ₹999 per month and ₹7,999 per year. Confirm the configured server prices and quota against the displayed offer before enabling purchases. Keep Razorpay credentials unset on a free pilot instance. Institution and enterprise access are inquiry only. Existing payment reconciliation remains available.

## Reproduce local checks

Use a fresh checkout with fully downloaded files, Node 26 and npm 11. Run from the repository root.

```sh
(cd backend && npm ci && npm test)
(cd frontend && npm ci && npm test && npm run build)
```

Backend integration tests use a temporary MongoDB replica set and loopback ports. An initial MongoDB binary download may be required. Set MONGOMS_SYSTEM_BINARY to a local mongod executable for offline runs. Run the student journey separately with `cd backend && npm test -- pilot.integration`. The test uses real HTTP and Socket.IO with synthetic students, temporary storage and simulated inference. Audio bytes in that test check transport only.

## Before inviting students

1. Deploy a private staging copy with separate test data. Confirm the frontend API and WebSocket origins, database, email, scoring, transcription and AI configuration. Check signup, email verification, sign-in and reconnect from a fresh browser.
2. Complete six exchanges with a real provider. Confirm the last turn appears in the saved transcript, the score matches history and refreshing never repeats the ranking change. Repeat with two accounts in a group discussion. Check that each receives feedback on their own contributions.
3. Check microphone permission, intelligible transcription, speaker playback, interruption and text fallback on the phones students will use. Repeat on campus Wi-Fi. Confirm an unavailable scorer or judge ends as unranked and no fabricated result appears on reload.
4. Explain which services receive speech and transcripts, who can see group feedback, storage duration and how to request deletion. Confirm those settings with the pilot organizer before collecting real student data. Use fictional topics and avoid personal details.
5. Start with five volunteers. Pause on missing turns, wrong-speaker attribution, invented outcomes or a failed privacy check. Review feedback against an instructor's independent notes before expanding to 30 students.

## What to measure

Record unique starts, completed sessions, unranked results, voluntary second sessions within seven days, and provider cost per completed session. Count failed or abandoned attempts separately. Ask students to name one change they actually made on the next attempt. Have an instructor review paired attempts without seeing the AI scores.

Treat 20 completions and 10 voluntary returns from 30 students as proposed decision thresholds. A free pilot cannot establish willingness to pay. Only count verified purchases from a separately approved paid trial. Track refunds and cost before drawing conclusions about margins.
