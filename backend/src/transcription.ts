import WebSocket from 'ws';
import { config } from './config';
import { conferenceState, streamToCallSid, addTranscript } from './state';
import { broadcast } from './websocket';

/**
 * Handles a single Twilio Media Stream WebSocket connection.
 * Receives audio from one participant, pipes it to Deepgram for real-time STT,
 * and broadcasts transcript lines to the dashboard.
 */
export function handleMediaStream(ws: WebSocket): void {
  let streamSid: string | null = null;
  let callSid: string | null = null;
  let deepgramWs: WebSocket | null = null;

  ws.on('message', (message: WebSocket.Data) => {
    const msg = JSON.parse(message.toString());

    switch (msg.event) {
      case 'connected':
        console.log('[STREAM] Twilio media stream connected');
        break;

      case 'start': {
        streamSid = msg.start.streamSid;
        callSid = msg.start.callSid;

        if (streamSid && callSid) {
          streamToCallSid[streamSid] = callSid;
        }

        console.log(`[STREAM] Stream started — streamSid=${streamSid} callSid=${callSid}`);

        // Connect to Deepgram for real-time transcription
        if (config.deepgramApiKey) {
          deepgramWs = connectDeepgram(callSid!);
        } else {
          console.log('[STREAM] No DEEPGRAM_API_KEY set — transcription disabled');
        }
        break;
      }

      case 'media': {
        // Forward audio payload to Deepgram
        if (deepgramWs && deepgramWs.readyState === WebSocket.OPEN) {
          // Twilio sends base64-encoded mulaw audio
          const audioBuffer = Buffer.from(msg.media.payload, 'base64');
          deepgramWs.send(audioBuffer);
        }
        break;
      }

      case 'stop': {
        console.log(`[STREAM] Stream stopped — streamSid=${streamSid}`);
        if (deepgramWs) {
          deepgramWs.close();
          deepgramWs = null;
        }
        if (streamSid) {
          delete streamToCallSid[streamSid];
        }
        break;
      }
    }
  });

  ws.on('close', () => {
    console.log(`[STREAM] WebSocket closed — streamSid=${streamSid}`);
    if (deepgramWs) {
      deepgramWs.close();
      deepgramWs = null;
    }
    if (streamSid) {
      delete streamToCallSid[streamSid];
    }
  });

  ws.on('error', (err) => {
    console.error('[STREAM] WebSocket error:', err.message);
  });
}

/**
 * Opens a WebSocket to Deepgram's real-time STT API for a given callSid.
 * Returns the Deepgram WebSocket so we can pipe audio to it.
 */
function connectDeepgram(callSid: string): WebSocket {
  const dgUrl = `wss://api.deepgram.com/v1/listen?encoding=mulaw&sample_rate=8000&channels=1&punctuate=true&interim_results=true`;

  const dgWs = new WebSocket(dgUrl, {
    headers: {
      Authorization: `Token ${config.deepgramApiKey}`,
    },
  });

  dgWs.on('open', () => {
    console.log(`[DEEPGRAM] Connected for callSid=${callSid}`);
  });

  dgWs.on('message', (data: WebSocket.Data) => {
    try {
      const response = JSON.parse(data.toString());
      const transcript = response.channel?.alternatives?.[0]?.transcript;
      const isFinal = response.is_final === true;

      if (transcript && transcript.trim().length > 0) {
        const participant = conferenceState.participants[callSid];
        const displayName = participant?.displayName || 'Unknown';

        const entry = addTranscript(callSid, transcript.trim(), isFinal);

        // Broadcast to dashboard
        broadcast('transcript', {
          id: entry.id,
          callSid,
          displayName,
          text: transcript.trim(),
          timestamp: entry.timestamp,
          isFinal,
        });
      }
    } catch (err) {
      // Ignore parse errors from Deepgram metadata messages
    }
  });

  dgWs.on('close', () => {
    console.log(`[DEEPGRAM] Disconnected for callSid=${callSid}`);
  });

  dgWs.on('error', (err) => {
    console.error(`[DEEPGRAM] Error for callSid=${callSid}:`, err.message);
  });

  return dgWs;
}
