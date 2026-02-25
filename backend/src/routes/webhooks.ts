import { Router, Request, Response } from 'express';
import { config, twilioClient } from '../config';
import { conferenceState, addParticipant, removeParticipant, addActivity, addTranscript, addCIResult, redirectingCallSids } from '../state';
import type { CIResult } from '../state';
import { broadcast } from '../websocket';

const router = Router();

/**
 * POST /webhooks/conference
 * Twilio status callback — fires on join, leave, mute, unmute events.
 */
router.post('/conference', (req: Request, res: Response) => {
  const {
    StatusCallbackEvent,
    CallSid,
    ConferenceSid,
    Muted,
    From,
  } = req.body;

  console.log(`[WEBHOOK /conference] Event=${StatusCallbackEvent} CallSid=${CallSid} ConferenceSid=${ConferenceSid} Muted=${Muted} From=${From}`);

  // Ignore call-progress status callbacks (from phone number config) — they don't carry
  // StatusCallbackEvent and are not conference events.
  if (!StatusCallbackEvent) {
    console.log(`[WEBHOOK /conference] Ignoring non-conference callback (CallStatus=${req.body.CallStatus || 'unknown'})`);
    res.sendStatus(200);
    return;
  }

  // Track the conference SID — update whenever we see a new/different one
  // This handles the case where a redirect causes conference-end + new conference creation
  if (ConferenceSid && conferenceState.conferenceSid !== ConferenceSid) {
    const isNew = !conferenceState.conferenceSid;
    conferenceState.conferenceSid = ConferenceSid;
    if (isNew) {
      conferenceState.startTime = Date.now();
    }
    console.log(`[WEBHOOK] Conference ${isNew ? 'started' : 'SID updated'}: ${ConferenceSid}`);
    broadcast('conference_event', {
      type: 'conference_started',
      conferenceSid: ConferenceSid,
      startTime: conferenceState.startTime,
    });
  }

  switch (StatusCallbackEvent) {
    case 'participant-join': {
      const participant = addParticipant(CallSid, From || 'Unknown', Muted === 'true');
      const event = addActivity('participant_joined', CallSid);
      broadcast('conference_event', {
        type: 'participant_joined',
        ...participant,
      });
      broadcast('activity', event);
      console.log(`[JOIN] ${participant.displayName} (${participant.callerId}) muted=${participant.muted}`);
      break;
    }

    case 'participant-leave': {
      // If participant is being redirected (e.g. hand-raise prompt),
      // keep them in state — they'll rejoin shortly.
      if (redirectingCallSids.has(CallSid)) {
        redirectingCallSids.delete(CallSid);
        console.log(`[REDIRECT-LEAVE] ${conferenceState.participants[CallSid]?.displayName || CallSid} — keeping in state (redirecting for DTMF)`);
        break;
      }

      const leaving = conferenceState.participants[CallSid];
      const event = addActivity('participant_left', CallSid);
      removeParticipant(CallSid);
      broadcast('conference_event', {
        type: 'participant_left',
        callSid: CallSid,
        callerId: leaving?.callerId,
        displayName: leaving?.displayName,
      });
      broadcast('activity', event);
      console.log(`[LEAVE] ${leaving?.displayName || CallSid}`);
      break;
    }

    // Twilio fires "participant-mute" for BOTH mute and unmute.
    // The Muted field ('true'/'false') tells you which it is.
    case 'participant-mute': {
      const isMuted = Muted === 'true';
      const p = conferenceState.participants[CallSid];
      if (p) p.muted = isMuted;
      const eventType = isMuted ? 'participant_muted' : 'participant_unmuted';
      const event = addActivity(eventType, CallSid);
      broadcast('conference_event', {
        type: eventType,
        callSid: CallSid,
      });
      broadcast('activity', event);
      console.log(`[MUTE] ${p?.displayName || CallSid} muted=${isMuted}`);
      break;
    }

    case 'participant-speech': {
      console.log(`[SPEAKER] ${conferenceState.participants[CallSid]?.displayName || CallSid} speaking`);
      break;
    }

    case 'conference-end': {
      // If participants are being redirected (e.g. hand-raise prompt), the conference
      // empties temporarily. Don't broadcast conference_ended — they'll rejoin shortly.
      if (redirectingCallSids.size > 0) {
        console.log(`[CONFERENCE ENDED] Suppressed — ${redirectingCallSids.size} participant(s) being redirected, will rejoin`);
        conferenceState.conferenceSid = null; // Clear so new SID gets picked up on rejoin
        break;
      }

      const event = addActivity('conference_ended', CallSid || 'system');
      broadcast('conference_event', { type: 'conference_ended' });
      broadcast('activity', event);
      console.log('[CONFERENCE ENDED]');
      break;
    }

    default: {
      console.log(`[WEBHOOK /conference] Unhandled event: ${StatusCallbackEvent}`);
      break;
    }
  }

  res.sendStatus(200);
});

/**
 * POST /webhooks/transcription
 * Twilio real-time transcription callback.
 */
router.post('/transcription', (req: Request, res: Response) => {
  const {
    TranscriptionEvent,
    TranscriptionData,
    CallSid,
    Final,
  } = req.body;

  console.log(`[WEBHOOK /transcription] Event=${TranscriptionEvent} CallSid=${CallSid} Final=${Final} DataLength=${TranscriptionData?.length || 0}`);

  if (TranscriptionEvent === 'transcription-content' && TranscriptionData) {
    const isFinal = Final === 'true';

    // Twilio may send TranscriptionData as JSON string: {"transcript":"Hello.","confidence":0.81}
    let text = '';
    try {
      const parsed = JSON.parse(TranscriptionData);
      text = (parsed.transcript || '').trim();
    } catch {
      // Plain text fallback
      text = TranscriptionData.trim();
    }

    if (text.length > 0) {
      const participant = conferenceState.participants[CallSid];

      // Skip transcripts from muted participants
      if (participant?.muted) {
        console.log(`[TRANSCRIPT] Skipping — ${participant.displayName} is muted: "${text}"`);
        res.sendStatus(200);
        return;
      }

      const displayName = participant?.displayName || 'Unknown';
      console.log(`[TRANSCRIPT] ${displayName}: "${text}" (final=${isFinal})`);
      const entry = addTranscript(CallSid, text, isFinal);

      broadcast('transcript', {
        id: entry.id,
        callSid: CallSid,
        displayName,
        text,
        timestamp: entry.timestamp,
        isFinal,
      });
    }
  } else if (TranscriptionEvent) {
    console.log(`[WEBHOOK /transcription] Non-content event: ${TranscriptionEvent}`);
  }

  res.sendStatus(200);
});

/**
 * POST /webhooks/intelligence
 * Twilio Conversational Intelligence webhook.
 * Fires when CI finishes processing a transcript (all operators complete).
 */
router.post('/intelligence', async (req: Request, res: Response) => {
  const transcriptSid = req.body.transcript_sid || req.body.TranscriptSid;
  const status = req.body.status || req.body.TranscriptStatus;

  console.log(`[WEBHOOK /intelligence] TranscriptSid=${transcriptSid} Status=${status}`);

  if (status !== 'completed') {
    console.log(`[WEBHOOK /intelligence] Ignoring non-completed status: ${status}`);
    res.sendStatus(200);
    return;
  }

  try {
    // Fetch operator results
    const operatorResults = await twilioClient.intelligence.v2
      .transcripts(transcriptSid)
      .operatorResults.list();

    // Fetch CI sentences (full transcript with timestamps)
    const sentences = await twilioClient.intelligence.v2
      .transcripts(transcriptSid)
      .sentences.list();

    const ciResult: CIResult = {
      transcriptSid,
      timestamp: Date.now(),
      operators: operatorResults.map((op: any) => ({
        name: op.name || op.operatorSid,
        operatorType: op.operatorType || 'unknown',
        predictedLabel: op.predictedLabel || null,
        predictedProbability: op.predictedProbability ?? null,
        labelProbabilities: op.labelProbabilities || null,
        extractResults: op.extractResults || null,
        textGenerationResults: op.textGenerationResults || null,
        utteranceResults: op.utteranceResults || [],
      })),
      sentences: sentences.map((s: any) => ({
        mediaChannel: s.mediaChannel ?? 0,
        sentenceIndex: s.sentenceIndex ?? 0,
        startTime: s.startTime ?? 0,
        endTime: s.endTime ?? 0,
        transcript: s.transcript || '',
        confidence: s.confidence ?? 0,
      })),
    };

    addCIResult(ciResult);
    broadcast('ci_result', ciResult);

    console.log(`[WEBHOOK /intelligence] Processed ${operatorResults.length} operator results, ${sentences.length} sentences`);
  } catch (err: any) {
    console.error(`[WEBHOOK /intelligence] Error fetching results:`, err.message || err);
  }

  res.sendStatus(200);
});

export default router;
