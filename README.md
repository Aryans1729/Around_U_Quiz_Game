# Realtime Quiz Demo

Minimal realtime quiz prototype powered by Express and Socket.io. The server keeps all quiz state in memory—perfect for demos or interviews.

## Getting Started

```bash
npm install
cp .env.example .env # or edit .env directly
npm run dev
# or npm start for a one-off run
```

Customize `PORT` or `QUIZ_DURATION_MS` via `.env`. Visit `http://localhost:3000` in two browser tabs (one admin, one player) to try the flow.

## Flow

1. `POST /session/create` issues a brand-new session id.
2. Clients connect over sockets and emit `join_session` with `{ sessionId, playerId, name, isAdmin }`.
3. The admin triggers `start_quiz`, which broadcasts the hard-coded question and a 10 s countdown.
4. Players call `submit_answer` before the timer expires. The server also ends early if everyone has answered.
5. Results are broadcast via `quiz_result`, after which the session is cleaned up.

The included UI under `public/` wires all of these steps together for quick manual testing.

