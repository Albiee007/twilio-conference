import express from 'express';
import cors from 'cors';
import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { WebSocketServer } from 'ws';
import { config } from './config';
import { setIO } from './websocket';
import voiceRoutes from './routes/voice';
import webhookRoutes from './routes/webhooks';
import apiRoutes from './routes/api';
import { conferenceState } from './state';
import { handleMediaStream } from './transcription';

const app = express();
const server = http.createServer(app);

// Socket.io
const io = new SocketIOServer(server, {
  cors: {
    origin: config.corsOrigin,
    methods: ['GET', 'POST'],
  },
});
setIO(io);

// WebSocket server for Twilio Media Streams — only needed for Deepgram provider
if (config.transcriptionProvider === 'deepgram') {
  const mediaWss = new WebSocketServer({ noServer: true });

  mediaWss.on('connection', (ws) => {
    handleMediaStream(ws);
  });

  // Route WebSocket upgrade requests: /media-stream → media WSS, everything else → Socket.io
  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url || '', `http://${request.headers.host}`).pathname;

    if (pathname === '/media-stream') {
      mediaWss.handleUpgrade(request, socket, head, (ws) => {
        mediaWss.emit('connection', ws, request);
      });
    }
    // Socket.io handles its own upgrade via the engine.io path, so no else needed
  });
}

// Middleware
app.use(cors({ origin: config.corsOrigin }));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Routes
app.use('/voice', voiceRoutes);
app.use('/webhooks', webhookRoutes);
app.use('/api', apiRoutes);

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', conference: !!conferenceState.conferenceSid });
});

// Socket.io connection
io.on('connection', (socket) => {
  console.log(`[WS] Dashboard connected: ${socket.id}`);

  // Send current state on connect (including transcript + CI results)
  socket.emit('state', {
    conferenceSid: conferenceState.conferenceSid,
    conferenceName: conferenceState.conferenceName,
    startTime: conferenceState.startTime,
    participants: conferenceState.participants,
    handRaiseQueue: conferenceState.handRaiseQueue,
    activityLog: conferenceState.activityLog,
    transcript: conferenceState.transcript,
    ciResults: conferenceState.ciResults,
  });

  socket.on('disconnect', () => {
    console.log(`[WS] Dashboard disconnected: ${socket.id}`);
  });
});

// Start
const providerLabel = config.transcriptionProvider === 'none'
  ? 'DISABLED'
  : `${config.transcriptionProvider.toUpperCase()}`;

server.listen(config.port, () => {
  console.log(`\n  Twilio Conference Backend running on port ${config.port}`);
  console.log(`  Base URL: ${config.baseUrl}`);
  console.log(`  Dashboard CORS: ${config.corsOrigin}`);
  console.log(`  Transcription: ${providerLabel}`);
  if (config.intelligenceEnabled) {
    if (config.intelligenceServiceSid) {
      console.log(`  Intelligence: ENABLED (Service: ${config.intelligenceServiceSid})`);
    } else {
      console.log(`  Intelligence: ENABLED — WARNING: INTELLIGENCE_SERVICE_SID not set. Run "npx ts-node src/setup.ts".`);
    }
  } else {
    console.log(`  Intelligence: DISABLED`);
  }
  console.log('');
  console.log(`  Webhook endpoints:`);
  console.log(`    POST ${config.baseUrl}/voice/incoming   — Participant inbound call`);
  console.log(`    POST ${config.baseUrl}/voice/host       — Host inbound call`);
  console.log(`    POST ${config.baseUrl}/voice/dtmf-handler — DTMF digit handler`);
  console.log(`    POST ${config.baseUrl}/webhooks/conference — Conference events`);
  if (config.transcriptionProvider === 'twilio') {
    console.log(`    POST ${config.baseUrl}/webhooks/transcription — Twilio transcription callback`);
  }
  if (config.transcriptionProvider === 'deepgram') {
    console.log(`    WSS  ${config.baseUrl.replace(/^http/, 'ws')}/media-stream — Deepgram audio stream`);
  }
  if (config.intelligenceEnabled && config.intelligenceServiceSid) {
    console.log(`    POST ${config.baseUrl}/webhooks/intelligence — CI completion callback`);
  }
  console.log('');
});
