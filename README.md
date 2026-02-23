# Twilio Conference Call — POC

Moderated phone conference system with DTMF hand-raise and real-time admin dashboard.

**Features:**
- Participants call a Twilio number and join muted
- Press `*1` to raise hand, `*2` to lower hand
- Host sees real-time dashboard with participant list, hand-raise queue, and activity log
- Host can mute/unmute/kick individual participants or mute all
- Host can end the entire conference

## Architecture

```
Participants (phone) ──> Twilio Cloud ──> Backend (Express + Socket.io) ──> Dashboard (React)
                          │                    │
                          └── DTMF Gather ─────┘
                          └── Conference Events ┘
```

## Setup

### 1. Twilio Account
- Get a Twilio account at https://www.twilio.com
- Buy a phone number
- Create an API Key at https://console.twilio.com/us1/account/keys-credentials/api-keys
- Create a TwiML App (for host browser audio, optional)

### 2. Backend

```bash
cd backend
cp .env.example .env    # Fill in your Twilio credentials
npm install
npm run dev
```

### 3. Expose with ngrok (for Twilio webhooks)

```bash
ngrok http 3001
```

Update `BASE_URL` in `.env` with your ngrok URL.

### 4. Configure Twilio Phone Number
In the Twilio Console, set your phone number's webhook:
- **When a call comes in:** `https://your-ngrok-url/voice/incoming` (HTTP POST)

### 5. Frontend

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 to see the admin dashboard.

## Twilio Webhook Routes

| Route | Purpose |
|---|---|
| `POST /voice/incoming` | Participant joins conference (muted) with DTMF gather |
| `POST /voice/host` | Host joins conference (unmuted, starts conference) |
| `POST /voice/dtmf-handler` | Processes *1 (raise hand) and *2 (lower hand) |
| `POST /webhooks/conference` | Conference events (join, leave, mute, unmute) |

## Dashboard API

| Route | Purpose |
|---|---|
| `GET /api/state` | Full conference state snapshot |
| `POST /api/mute/:callSid` | Mute a participant |
| `POST /api/unmute/:callSid` | Unmute a participant |
| `POST /api/kick/:callSid` | Remove a participant |
| `POST /api/dismiss-hand/:callSid` | Dismiss a hand-raise |
| `POST /api/mute-all` | Mute all participants |
| `POST /api/end-conference` | End the conference |
| `GET /api/token` | Twilio Access Token for host browser audio |

## Tech Stack

- **Backend:** Node.js, Express, TypeScript, Socket.io, Twilio SDK
- **Frontend:** React 18, Vite, TypeScript, Tailwind CSS, Socket.io Client
- **State:** In-memory (suitable for POC, use Redis for production)
