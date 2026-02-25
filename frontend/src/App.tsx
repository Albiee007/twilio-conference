import { useState, useCallback, useEffect } from 'react';
import { useConferenceSocket } from './hooks/useConferenceSocket';
import ParticipantList from './components/ParticipantList';
import HandRaiseQueue from './components/HandRaiseQueue';
import ConferenceControls from './components/ConferenceControls';
import ActivityLog from './components/ActivityLog';
import LiveTranscript from './components/LiveTranscript';
import IntelligencePanel from './components/IntelligencePanel';
import type { Participant, ActivityEvent, TranscriptEntry, CIResult } from './types';

export default function App() {
  const [conferenceSid, setConferenceSid] = useState<string | null>(null);
  const [startTime, setStartTime] = useState<number | null>(null);
  const [participants, setParticipants] = useState<Record<string, Participant>>({});
  const [handRaiseQueue, setHandRaiseQueue] = useState<string[]>([]);
  const [activityLog, setActivityLog] = useState<ActivityEvent[]>([]);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [interimLine, setInterimLine] = useState<TranscriptEntry | null>(null);
  const [ciResults, setCIResults] = useState<CIResult[]>([]);
  const [now, setNow] = useState(Date.now());

  // Tick every second for timers
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  // Socket handlers
  const onState = useCallback((state: {
    conferenceSid: string | null;
    startTime: number | null;
    participants: Record<string, Participant>;
    handRaiseQueue: string[];
    activityLog: ActivityEvent[];
    transcript?: TranscriptEntry[];
    ciResults?: CIResult[];
  }) => {
    setConferenceSid(state.conferenceSid);
    setStartTime(state.startTime);
    setParticipants(state.participants);
    setHandRaiseQueue(state.handRaiseQueue);
    setActivityLog(state.activityLog);
    if (state.transcript) {
      setTranscript(state.transcript);
    }
    if (state.ciResults) {
      setCIResults(state.ciResults);
    }
  }, []);

  const onConferenceStarted = useCallback((data: { conferenceSid: string; startTime: number }) => {
    setConferenceSid(data.conferenceSid);
    setStartTime(data.startTime);
  }, []);

  const onParticipantJoined = useCallback((p: Participant) => {
    setParticipants(prev => ({ ...prev, [p.callSid]: p }));
  }, []);

  const onParticipantLeft = useCallback((callSid: string) => {
    setParticipants(prev => {
      const next = { ...prev };
      delete next[callSid];
      return next;
    });
    setHandRaiseQueue(prev => prev.filter(sid => sid !== callSid));
  }, []);

  const onParticipantMuted = useCallback((callSid: string) => {
    setParticipants(prev => ({
      ...prev,
      [callSid]: prev[callSid] ? { ...prev[callSid], muted: true } : prev[callSid],
    }));
  }, []);

  const onParticipantUnmuted = useCallback((callSid: string) => {
    setParticipants(prev => ({
      ...prev,
      [callSid]: prev[callSid]
        ? { ...prev[callSid], muted: false, handRaised: false, handRaisedAt: null }
        : prev[callSid],
    }));
    setHandRaiseQueue(prev => prev.filter(sid => sid !== callSid));
  }, []);

  const onHandRaised = useCallback((data: { callSid: string; queuePos: number }) => {
    setParticipants(prev => ({
      ...prev,
      [data.callSid]: prev[data.callSid]
        ? { ...prev[data.callSid], handRaised: true, handRaisedAt: Date.now() }
        : prev[data.callSid],
    }));
    setHandRaiseQueue(prev =>
      prev.includes(data.callSid) ? prev : [...prev, data.callSid]
    );
  }, []);

  const onHandLowered = useCallback((callSid: string) => {
    setParticipants(prev => ({
      ...prev,
      [callSid]: prev[callSid]
        ? { ...prev[callSid], handRaised: false, handRaisedAt: null }
        : prev[callSid],
    }));
    setHandRaiseQueue(prev => prev.filter(sid => sid !== callSid));
  }, []);

  const onMuteAll = useCallback(() => {
    setParticipants(prev => {
      const next: Record<string, Participant> = {};
      for (const [k, v] of Object.entries(prev)) {
        next[k] = { ...v, muted: true };
      }
      return next;
    });
  }, []);

  const onConferenceEnded = useCallback(() => {
    setConferenceSid(null);
    setStartTime(null);
    setParticipants({});
    setHandRaiseQueue([]);
    setTranscript([]);
    setInterimLine(null);
  }, []);

  const onActivity = useCallback((event: ActivityEvent) => {
    setActivityLog(prev => [...prev, event]);
  }, []);

  const onTranscript = useCallback((entry: TranscriptEntry) => {
    if (entry.isFinal) {
      setTranscript(prev => [...prev, entry]);
      setInterimLine(null);
    } else {
      setInterimLine(entry);
    }
  }, []);

  const onCIResult = useCallback((result: CIResult) => {
    setCIResults(prev => [...prev, result]);
  }, []);

  useConferenceSocket({
    onState,
    onParticipantJoined,
    onParticipantLeft,
    onParticipantMuted,
    onParticipantUnmuted,
    onHandRaised,
    onHandLowered,
    onConferenceStarted,
    onMuteAll,
    onConferenceEnded,
    onActivity,
    onTranscript,
    onCIResult,
  });

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-primary text-white px-6 py-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Conference Dashboard</h1>
          <p className="text-xs text-gray-400">
            Twilio Conference Call — Host Admin Panel
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full ${
              conferenceSid
                ? 'bg-green-500/20 text-green-400'
                : 'bg-gray-500/20 text-gray-400'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                conferenceSid ? 'bg-green-400 animate-pulse-green' : 'bg-gray-500'
              }`}
            />
            {conferenceSid ? 'Conference Active' : 'Waiting for Conference'}
          </span>
        </div>
      </header>

      {/* Dashboard Grid */}
      <main className="max-w-7xl mx-auto p-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left column — Participants + Hand Raise + Transcript */}
        <div className="lg:col-span-2 space-y-6">
          <ParticipantList participants={participants} now={now} />
          <HandRaiseQueue queue={handRaiseQueue} participants={participants} />
          <LiveTranscript transcript={transcript} interimLine={interimLine} />
          {ciResults.length > 0 && (
            <IntelligencePanel ciResults={ciResults} />
          )}
        </div>

        {/* Right column — Controls + Activity */}
        <div className="space-y-6">
          <ConferenceControls
            conferenceSid={conferenceSid}
            startTime={startTime}
            participantCount={Object.keys(participants).length}
            now={now}
          />
          <ActivityLog events={activityLog} />
        </div>
      </main>
    </div>
  );
}
