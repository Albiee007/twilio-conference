import { Router, Request, Response } from 'express';
import twilio from 'twilio';
import { config, twilioClient } from '../config';
import { conferenceState, raiseHand, lowerHand, addActivity } from '../state';
import { broadcast } from '../websocket';

const router = Router();
const VoiceResponse = twilio.twiml.VoiceResponse;

// Valid ConferenceEvents: start, end, join, leave, mute, hold, modify, speaker, announcement
// "mute" fires for both mute AND unmute — the Muted field in the webhook tells you which
const CONFERENCE_EVENTS: ('start' | 'end' | 'join' | 'leave' | 'mute' | 'hold' | 'speaker')[] =
  ['start', 'end', 'join', 'leave', 'mute', 'speaker'];

const CONFERENCE_OPTS_PARTICIPANT = {
  startConferenceOnEnter: false,
  endConferenceOnExit: false,
  statusCallback: `${config.baseUrl}/webhooks/conference`,
  statusCallbackEvent: CONFERENCE_EVENTS,
  waitUrl: 'http://twimlets.com/holdmusic?Bucket=com.twilio.music.classical',
};

// Convert http(s) BASE_URL to wss:// for Twilio Media Streams (Deepgram)
function getStreamUrl(): string {
  return config.baseUrl.replace(/^http/, 'ws') + '/media-stream';
}

const TRANSCRIPTION_NAME = 'live';

/**
 * Stops any existing Twilio transcription session on this call.
 * Safe to call even if no session is active (Twilio treats it as a no-op).
 */
function stopTranscription(twiml: InstanceType<typeof VoiceResponse>): void {
  if (config.transcriptionProvider === 'twilio') {
    const stop = twiml.stop();
    (stop as any).transcription({ name: TRANSCRIPTION_NAME });
  }
}

/**
 * Adds transcription to TwiML based on the configured provider.
 * Always stops any existing session first to prevent duplicate sessions
 * (which can happen when a call is redirected for DTMF/hand-raise).
 *
 *  - 'twilio'   → <Stop> old + <Start><Transcription> with webhook callback
 *  - 'deepgram'  → <Start><Stream> piped to Deepgram via WebSocket
 *  - 'none'      → no transcription
 */
function addTranscriptionToTwiml(twiml: InstanceType<typeof VoiceResponse>): void {
  const provider = config.transcriptionProvider;

  if (provider === 'twilio') {
    // Stop any existing transcription to avoid duplicate sessions
    stopTranscription(twiml);

    const start = twiml.start();
    const transcriptionAttrs: Record<string, any> = {
      name: TRANSCRIPTION_NAME,
      statusCallbackUrl: `${config.baseUrl}/webhooks/transcription`,
      statusCallbackMethod: 'POST',
      track: 'inbound_track',
      partialResults: true,
    };
    // Attach Conversational Intelligence if enabled
    if (config.intelligenceEnabled && config.intelligenceServiceSid) {
      transcriptionAttrs.intelligenceService = config.intelligenceServiceSid;
    }
    (start as any).transcription(transcriptionAttrs);
  } else if (provider === 'deepgram' && config.deepgramApiKey) {
    const start = twiml.start();
    start.stream({ url: getStreamUrl() });
  }
  // 'none' → do nothing
}

/**
 * POST /voice/incoming
 * Twilio webhook — handles inbound participant calls.
 * Gather runs first to catch DTMF (*1 to raise hand).
 * If no input within timeout, falls through to Dial > Conference.
 */
router.post('/incoming', (req: Request, res: Response) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;
  console.log(`[VOICE /incoming] CallSid=${callSid} From=${from}`);

  const twiml = new VoiceResponse();

  twiml.say(
    { voice: 'Polly.Joanna' },
    'Welcome to the conference. You will be muted on entry. Press star 1 at any time to raise your hand.'
  );

  // Short gather — gives participant a chance to raise hand before joining
  const gather = twiml.gather({
    input: ['dtmf'],
    action: `${config.baseUrl}/voice/dtmf-handler`,
    method: 'POST',
    timeout: 3,
    numDigits: 2,
    finishOnKey: '',
  });
  gather.say({ voice: 'Polly.Joanna' }, 'Press star 1 now, or hold to join the conference.');

  // Start transcription (twilio or deepgram based on env)
  addTranscriptionToTwiml(twiml);

  // Fall-through: no digits pressed → join conference muted
  const dial = twiml.dial();
  dial.conference({
    muted: true,
    ...CONFERENCE_OPTS_PARTICIPANT,
  }, 'MainRoom');

  const xml = twiml.toString();
  console.log(`[VOICE /incoming] TwiML response:\n${xml}`);
  res.type('text/xml');
  res.send(xml);
});

/**
 * POST /voice/host
 * Twilio webhook — host joins the conference (unmuted, starts conference).
 * Used by both phone calls and the TwiML App (browser-based Twilio Client).
 */
router.post('/host', (req: Request, res: Response) => {
  const callSid = req.body.CallSid;
  console.log(`[VOICE /host] CallSid=${callSid}`);

  const twiml = new VoiceResponse();

  twiml.say(
    { voice: 'Polly.Joanna' },
    'Welcome, host. You are now joining the conference.'
  );

  // Start transcription (twilio or deepgram based on env)
  addTranscriptionToTwiml(twiml);

  const dial = twiml.dial();
  dial.conference({
    muted: false,
    startConferenceOnEnter: true,
    endConferenceOnExit: false,
    statusCallback: `${config.baseUrl}/webhooks/conference`,
    statusCallbackEvent: CONFERENCE_EVENTS,
  }, 'MainRoom');

  res.type('text/xml');
  res.send(twiml.toString());
});

/**
 * POST /voice/dtmf-handler
 * Twilio webhook — fired when a participant presses digits before/during conference.
 * Processes hand-raise (*1) and lower-hand (*2), then places them into the conference.
 */
router.post('/dtmf-handler', async (req: Request, res: Response) => {
  const digits = req.body.Digits as string;
  const callSid = req.body.CallSid as string;
  console.log(`[VOICE /dtmf-handler] CallSid=${callSid} Digits="${digits}"`);
  console.log(`[VOICE /dtmf-handler] Participant in state: ${!!conferenceState.participants[callSid]}`);

  const twiml = new VoiceResponse();

  if (digits === '*1') {
    console.log(`[VOICE /dtmf-handler] Processing *1 (raise hand) for ${callSid}`);
    const queuePos = raiseHand(callSid);
    console.log(`[VOICE /dtmf-handler] raiseHand result: queuePos=${queuePos}`);
    if (queuePos !== null) {
      const participant = conferenceState.participants[callSid];
      console.log(`[VOICE /dtmf-handler] Broadcasting hand_raised for ${participant?.displayName}`);
      const event = addActivity('hand_raised', callSid);
      broadcast('conference_event', {
        type: 'hand_raised',
        callSid,
        callerId: participant?.callerId,
        displayName: participant?.displayName,
        queuePos,
      });
      broadcast('activity', event);
    } else {
      console.log(`[VOICE /dtmf-handler] raiseHand returned null — participant not in state or already raised`);
    }
    twiml.say({ voice: 'Polly.Joanna' }, 'Your hand has been raised. Please wait for the host. Joining the conference now.');
  } else if (digits === '*2') {
    console.log(`[VOICE /dtmf-handler] Processing *2 (lower hand) for ${callSid}`);
    lowerHand(callSid);
    const participant = conferenceState.participants[callSid];
    const event = addActivity('hand_lowered', callSid);
    broadcast('conference_event', {
      type: 'hand_lowered',
      callSid,
      callerId: participant?.callerId,
      displayName: participant?.displayName,
    });
    broadcast('activity', event);
    twiml.say({ voice: 'Polly.Joanna' }, 'Your hand has been lowered. Joining the conference now.');
  } else {
    console.log(`[VOICE /dtmf-handler] Unknown digits "${digits}" — joining conference`);
    twiml.say({ voice: 'Polly.Joanna' }, 'Joining the conference now.');
  }

  // Start transcription (twilio or deepgram based on env)
  addTranscriptionToTwiml(twiml);

  // Place participant into the conference
  const participant = conferenceState.participants[callSid];
  const muted = participant ? participant.muted : true;
  console.log(`[VOICE /dtmf-handler] Rejoining conference muted=${muted}`);
  const dial = twiml.dial();
  dial.conference({
    muted,
    ...CONFERENCE_OPTS_PARTICIPANT,
  }, 'MainRoom');

  res.type('text/xml');
  res.send(twiml.toString());
});

/**
 * POST /voice/gather-hand-raise
 * TwiML page used when we redirect a participant OUT of the conference
 * to collect a hand-raise DTMF, then return them to the conference.
 * Triggered via the REST API: client.calls(callSid).update({ url: thisUrl })
 */
router.post('/gather-hand-raise', (req: Request, res: Response) => {
  const callSid = req.body.CallSid as string;
  const participant = conferenceState.participants[callSid];
  console.log(`[VOICE /gather-hand-raise] CallSid=${callSid} displayName=${participant?.displayName || 'unknown'}`);
  console.log(`[VOICE /gather-hand-raise] Full req.body keys: ${Object.keys(req.body).join(', ')}`);

  const twiml = new VoiceResponse();

  // Stop the old transcription immediately on redirect (before Gather blocks)
  stopTranscription(twiml);

  const gather = twiml.gather({
    input: ['dtmf'],
    action: `${config.baseUrl}/voice/dtmf-handler`,
    method: 'POST',
    timeout: 5,
    numDigits: 2,
    finishOnKey: '',
  });
  gather.say(
    { voice: 'Polly.Joanna' },
    'Press star 1 to raise your hand. Press star 2 to lower your hand. Or wait to return to the conference.'
  );

  // Start transcription (twilio or deepgram based on env)
  addTranscriptionToTwiml(twiml);

  // Fall-through: no input → rejoin conference with same mute state
  const muted = participant ? participant.muted : true;
  console.log(`[VOICE /gather-hand-raise] Fall-through will rejoin muted=${muted}`);
  const dial = twiml.dial();
  dial.conference({
    muted,
    ...CONFERENCE_OPTS_PARTICIPANT,
  }, 'MainRoom');

  const xml = twiml.toString();
  console.log(`[VOICE /gather-hand-raise] TwiML:\n${xml}`);
  res.type('text/xml');
  res.send(xml);
});

export default router;
