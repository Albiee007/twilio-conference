export interface Participant {
  callSid: string;
  callerId: string;
  displayName: string;
  muted: boolean;
  handRaised: boolean;
  handRaisedAt: number | null;
  joinedAt: number;
}

export interface ActivityEvent {
  id: number;
  type: string;
  callSid: string;
  callerId: string;
  displayName: string;
  timestamp: number;
  detail?: string;
}

export interface TranscriptEntry {
  id: number;
  callSid: string;
  displayName: string;
  text: string;
  timestamp: number;
  isFinal: boolean;
}

export interface CIOperatorResult {
  name: string;
  operatorType: string;
  predictedLabel: string | null;
  predictedProbability: number | null;
  labelProbabilities: Record<string, number> | null;
  extractResults: any;
  textGenerationResults: any;
  utteranceResults: any[];
}

export interface CISentence {
  mediaChannel: number;
  sentenceIndex: number;
  startTime: number;
  endTime: number;
  transcript: string;
  confidence: number;
}

export interface CIResult {
  transcriptSid: string;
  timestamp: number;
  operators: CIOperatorResult[];
  sentences: CISentence[];
}

export interface ConferenceState {
  conferenceSid: string | null;
  conferenceName: string;
  startTime: number | null;
  participants: Record<string, Participant>;
  handRaiseQueue: string[]; // ordered callSids
  hostCallSid: string | null;
  activityLog: ActivityEvent[];
  transcript: TranscriptEntry[];
  ciResults: CIResult[];
  participantCounter: number;
  eventCounter: number;
  transcriptCounter: number;
}

export const conferenceState: ConferenceState = {
  conferenceSid: null,
  conferenceName: 'MainRoom',
  startTime: null,
  participants: {},
  handRaiseQueue: [],
  hostCallSid: null,
  activityLog: [],
  transcript: [],
  ciResults: [],
  participantCounter: 0,
  eventCounter: 0,
  transcriptCounter: 0,
};

// Map stream SID → callSid so we can identify who's speaking in transcription
export const streamToCallSid: Record<string, string> = {};

// Track callSids that are being redirected (e.g. for hand-raise prompt).
// When participant-leave fires for these, we keep them in state so they
// don't get deleted and re-added as a new participant.
export const redirectingCallSids = new Set<string>();

export function addParticipant(callSid: string, callerId: string, muted: boolean): Participant {
  // If participant already exists (rejoining after redirect), update muted state and return existing
  const existing = conferenceState.participants[callSid];
  if (existing) {
    existing.muted = muted;
    return existing;
  }

  conferenceState.participantCounter++;
  const participant: Participant = {
    callSid,
    callerId,
    displayName: `Participant ${conferenceState.participantCounter}`,
    muted,
    handRaised: false,
    handRaisedAt: null,
    joinedAt: Date.now(),
  };
  conferenceState.participants[callSid] = participant;
  return participant;
}

export function removeParticipant(callSid: string): void {
  // Remove from hand-raise queue
  conferenceState.handRaiseQueue = conferenceState.handRaiseQueue.filter(sid => sid !== callSid);
  delete conferenceState.participants[callSid];
}

export function raiseHand(callSid: string): number | null {
  const participant = conferenceState.participants[callSid];
  if (!participant || participant.handRaised) return null;

  participant.handRaised = true;
  participant.handRaisedAt = Date.now();
  conferenceState.handRaiseQueue.push(callSid);
  return conferenceState.handRaiseQueue.length; // queue position
}

export function lowerHand(callSid: string): void {
  const participant = conferenceState.participants[callSid];
  if (!participant) return;

  participant.handRaised = false;
  participant.handRaisedAt = null;
  conferenceState.handRaiseQueue = conferenceState.handRaiseQueue.filter(sid => sid !== callSid);
}

export function addTranscript(callSid: string, text: string, isFinal: boolean): TranscriptEntry {
  const participant = conferenceState.participants[callSid];
  conferenceState.transcriptCounter++;
  const entry: TranscriptEntry = {
    id: conferenceState.transcriptCounter,
    callSid,
    displayName: participant?.displayName || 'Unknown',
    text,
    timestamp: Date.now(),
    isFinal,
  };
  if (isFinal) {
    conferenceState.transcript.push(entry);
    // Keep last 200 transcript entries
    if (conferenceState.transcript.length > 200) {
      conferenceState.transcript = conferenceState.transcript.slice(-200);
    }
  }
  return entry;
}

export function addCIResult(result: CIResult): void {
  conferenceState.ciResults.push(result);
  if (conferenceState.ciResults.length > 50) {
    conferenceState.ciResults = conferenceState.ciResults.slice(-50);
  }
}

export function addActivity(type: string, callSid: string, detail?: string): ActivityEvent {
  const participant = conferenceState.participants[callSid];
  conferenceState.eventCounter++;
  const event: ActivityEvent = {
    id: conferenceState.eventCounter,
    type,
    callSid,
    callerId: participant?.callerId || 'Unknown',
    displayName: participant?.displayName || 'Unknown',
    timestamp: Date.now(),
    detail,
  };
  conferenceState.activityLog.push(event);
  // Keep last 100 events
  if (conferenceState.activityLog.length > 100) {
    conferenceState.activityLog = conferenceState.activityLog.slice(-100);
  }
  return event;
}

export function resetState(): void {
  conferenceState.conferenceSid = null;
  conferenceState.startTime = null;
  conferenceState.participants = {};
  conferenceState.handRaiseQueue = [];
  conferenceState.hostCallSid = null;
  conferenceState.activityLog = [];
  conferenceState.transcript = [];
  conferenceState.ciResults = [];
  conferenceState.participantCounter = 0;
  conferenceState.eventCounter = 0;
  conferenceState.transcriptCounter = 0;
  redirectingCallSids.clear();
  // Clear stream mappings
  for (const key of Object.keys(streamToCallSid)) {
    delete streamToCallSid[key];
  }
}
