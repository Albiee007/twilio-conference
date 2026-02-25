import { Router, Request, Response } from 'express';
import twilio from 'twilio';
import { config, twilioClient } from '../config';
import { conferenceState, lowerHand, addActivity, resetState, redirectingCallSids } from '../state';
import { broadcast } from '../websocket';

const router = Router();
const AccessToken = twilio.jwt.AccessToken;
const VoiceGrant = AccessToken.VoiceGrant;

/**
 * GET /api/state
 * Returns the full conference state snapshot for the dashboard on initial load.
 */
router.get('/state', (_req: Request, res: Response) => {
  res.json({
    conferenceSid: conferenceState.conferenceSid,
    conferenceName: conferenceState.conferenceName,
    startTime: conferenceState.startTime,
    participants: conferenceState.participants,
    handRaiseQueue: conferenceState.handRaiseQueue,
    hostCallSid: conferenceState.hostCallSid,
    activityLog: conferenceState.activityLog,
    transcript: conferenceState.transcript,
    ciResults: conferenceState.ciResults,
  });
});

/**
 * GET /api/ci-results
 * Returns all stored CI analysis results.
 */
router.get('/ci-results', (_req: Request, res: Response) => {
  res.json({ ciResults: conferenceState.ciResults });
});

/**
 * POST /api/mute/:callSid
 * Host mutes a specific participant.
 */
router.post('/mute/:callSid', async (req: Request, res: Response) => {
  const callSid = req.params.callSid as string;
  const participant = conferenceState.participants[callSid];

  if (!participant) {
    res.status(404).json({ error: 'Participant not found' });
    return;
  }

  if (!conferenceState.conferenceSid) {
    res.status(400).json({ error: 'No active conference' });
    return;
  }

  try {
    await twilioClient
      .conferences(conferenceState.conferenceSid)
      .participants(callSid)
      .update({ muted: true });

    participant.muted = true;
    const event = addActivity('participant_muted', callSid, 'Muted by host');
    broadcast('conference_event', { type: 'participant_muted', callSid });
    broadcast('activity', event);

    res.json({ success: true, muted: true });
  } catch (err) {
    console.error('Mute error:', err);
    res.status(500).json({ error: 'Failed to mute participant' });
  }
});

/**
 * POST /api/unmute/:callSid
 * Host unmutes a specific participant. Also clears their hand-raise.
 */
router.post('/unmute/:callSid', async (req: Request, res: Response) => {
  const callSid = req.params.callSid as string;
  const participant = conferenceState.participants[callSid];

  if (!participant) {
    res.status(404).json({ error: 'Participant not found' });
    return;
  }

  if (!conferenceState.conferenceSid) {
    res.status(400).json({ error: 'No active conference' });
    return;
  }

  try {
    await twilioClient
      .conferences(conferenceState.conferenceSid)
      .participants(callSid)
      .update({ muted: false });

    participant.muted = false;
    lowerHand(callSid);

    const event = addActivity('participant_unmuted', callSid, 'Unmuted by host');
    broadcast('conference_event', {
      type: 'participant_unmuted',
      callSid,
    });
    broadcast('activity', event);

    res.json({ success: true, muted: false });
  } catch (err) {
    console.error('Unmute error:', err);
    res.status(500).json({ error: 'Failed to unmute participant' });
  }
});

/**
 * POST /api/kick/:callSid
 * Host removes a participant from the conference.
 */
router.post('/kick/:callSid', async (req: Request, res: Response) => {
  const callSid = req.params.callSid as string;

  if (!conferenceState.conferenceSid) {
    res.status(400).json({ error: 'No active conference' });
    return;
  }

  try {
    await twilioClient
      .conferences(conferenceState.conferenceSid)
      .participants(callSid)
      .remove();

    const event = addActivity('participant_kicked', callSid, 'Removed by host');
    broadcast('activity', event);

    res.json({ success: true });
  } catch (err) {
    console.error('Kick error:', err);
    res.status(500).json({ error: 'Failed to remove participant' });
  }
});

/**
 * POST /api/mute-all
 * Host mutes all participants in the conference.
 */
router.post('/mute-all', async (_req: Request, res: Response) => {
  if (!conferenceState.conferenceSid) {
    res.status(400).json({ error: 'No active conference' });
    return;
  }

  try {
    const promises = Object.keys(conferenceState.participants).map(callSid =>
      twilioClient
        .conferences(conferenceState.conferenceSid!)
        .participants(callSid)
        .update({ muted: true })
        .then(() => {
          const p = conferenceState.participants[callSid];
          if (p) p.muted = true;
        })
        .catch(err => console.error(`Mute failed for ${callSid}:`, err))
    );

    await Promise.all(promises);

    const event = addActivity('mute_all', 'system', 'All participants muted by host');
    broadcast('conference_event', { type: 'mute_all' });
    broadcast('activity', event);

    res.json({ success: true });
  } catch (err) {
    console.error('Mute-all error:', err);
    res.status(500).json({ error: 'Failed to mute all' });
  }
});

/**
 * POST /api/end-conference
 * Host ends the entire conference.
 */
router.post('/end-conference', async (_req: Request, res: Response) => {
  if (!conferenceState.conferenceSid) {
    res.status(400).json({ error: 'No active conference' });
    return;
  }

  try {
    await twilioClient
      .conferences(conferenceState.conferenceSid)
      .update({ status: 'completed' });

    const event = addActivity('conference_ended', 'system', 'Conference ended by host');
    broadcast('conference_event', { type: 'conference_ended' });
    broadcast('activity', event);

    resetState();

    res.json({ success: true });
  } catch (err) {
    console.error('End conference error:', err);
    res.status(500).json({ error: 'Failed to end conference' });
  }
});

/**
 * GET /api/token
 * Generates a Twilio Access Token so the host can join via browser (Twilio Client JS SDK).
 */
router.get('/token', (_req: Request, res: Response) => {
  if (!config.twilio.apiKey || !config.twilio.apiSecret) {
    res.status(500).json({ error: 'Twilio API Key/Secret not configured' });
    return;
  }

  const token = new AccessToken(
    config.twilio.accountSid,
    config.twilio.apiKey,
    config.twilio.apiSecret,
    { identity: 'host' }
  );

  const voiceGrant = new VoiceGrant({
    outgoingApplicationSid: config.twilio.twimlAppSid,
    incomingAllow: true,
  });

  token.addGrant(voiceGrant);

  res.json({ token: token.toJwt() });
});

/**
 * POST /api/dismiss-hand/:callSid
 * Host dismisses a participant's hand-raise without unmuting.
 */
router.post('/dismiss-hand/:callSid', (req: Request, res: Response) => {
  const callSid = req.params.callSid as string;
  lowerHand(callSid);

  const event = addActivity('hand_dismissed', callSid, 'Dismissed by host');
  broadcast('conference_event', { type: 'hand_lowered', callSid });
  broadcast('activity', event);

  res.json({ success: true });
});

/**
 * POST /api/prompt-hand-raise/:callSid
 * Redirects a participant's call out of the conference to a Gather TwiML page,
 * letting them press *1 to raise hand, then auto-returns them to the conference.
 *
 * This is the mechanism for DTMF while "in" a conference — Twilio can't detect
 * DTMF inside <Dial><Conference>, so we briefly redirect the call via REST API.
 */
router.post('/prompt-hand-raise/:callSid', async (req: Request, res: Response) => {
  const callSid = req.params.callSid as string;
  const participant = conferenceState.participants[callSid];
  console.log(`[PROMPT] Redirecting ${participant?.displayName || callSid} for hand-raise gather`);

  try {
    // Mark as redirecting so participant-leave webhook doesn't delete them from state
    redirectingCallSids.add(callSid);

    await twilioClient.calls(callSid).update({
      url: `${config.baseUrl}/voice/gather-hand-raise`,
      method: 'POST',
    });

    console.log(`[PROMPT] Successfully redirected ${participant?.displayName || callSid}`);
    res.json({ success: true });
  } catch (err: any) {
    redirectingCallSids.delete(callSid);
    console.error(`[PROMPT] Failed to redirect ${callSid}:`, err.message || err);
    res.status(500).json({ error: 'Failed to prompt participant' });
  }
});

/**
 * POST /api/prompt-all-hand-raise
 * Prompts ALL muted participants for hand-raise by redirecting their calls.
 */
router.post('/prompt-all-hand-raise', async (_req: Request, res: Response) => {
  try {
    const eligible = Object.values(conferenceState.participants)
      .filter(p => !p.handRaised);

    console.log(`[PROMPT-ALL] ${eligible.length} eligible participant(s) out of ${Object.keys(conferenceState.participants).length} total`);

    if (eligible.length === 0) {
      res.json({ success: true, prompted: 0 });
      return;
    }

    const promises = eligible.map(p => {
      redirectingCallSids.add(p.callSid);
      console.log(`[PROMPT-ALL] Redirecting ${p.displayName} (${p.callSid})`);
      return twilioClient.calls(p.callSid).update({
        url: `${config.baseUrl}/voice/gather-hand-raise`,
        method: 'POST',
      }).catch(err => {
        redirectingCallSids.delete(p.callSid);
        console.error(`[PROMPT-ALL] Failed for ${p.displayName}:`, err.message || err);
      });
    });

    await Promise.all(promises);
    res.json({ success: true, prompted: promises.length });
  } catch (err) {
    console.error('Prompt-all error:', err);
    res.status(500).json({ error: 'Failed to prompt participants' });
  }
});

export default router;
