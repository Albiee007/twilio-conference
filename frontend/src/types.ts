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

export interface ConferenceState {
  conferenceSid: string | null;
  conferenceName: string;
  startTime: number | null;
  participants: Record<string, Participant>;
  handRaiseQueue: string[];
  activityLog: ActivityEvent[];
  transcript: TranscriptEntry[];
}
