import { useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { ConferenceState, Participant, ActivityEvent, TranscriptEntry, CIResult } from '../types';

const SOCKET_URL = 'http://localhost:3001';

interface Handlers {
  onState: (state: ConferenceState) => void;
  onParticipantJoined: (p: Participant) => void;
  onParticipantLeft: (callSid: string) => void;
  onParticipantMuted: (callSid: string) => void;
  onParticipantUnmuted: (callSid: string) => void;
  onHandRaised: (data: { callSid: string; queuePos: number }) => void;
  onHandLowered: (callSid: string) => void;
  onConferenceStarted: (data: { conferenceSid: string; startTime: number }) => void;
  onMuteAll: () => void;
  onConferenceEnded: () => void;
  onActivity: (event: ActivityEvent) => void;
  onTranscript: (entry: TranscriptEntry) => void;
  onCIResult: (result: CIResult) => void;
}

export function useConferenceSocket(handlers: Handlers) {
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const socket = io(SOCKET_URL);
    socketRef.current = socket;

    // Initial full state on connect
    socket.on('state', (state: ConferenceState) => {
      handlers.onState(state);
    });

    // Real-time conference events
    socket.on('conference_event', (data: { type: string; [key: string]: unknown }) => {
      switch (data.type) {
        case 'participant_joined':
          handlers.onParticipantJoined(data as unknown as Participant);
          break;
        case 'participant_left':
          handlers.onParticipantLeft(data.callSid as string);
          break;
        case 'participant_muted':
          handlers.onParticipantMuted(data.callSid as string);
          break;
        case 'participant_unmuted':
          handlers.onParticipantUnmuted(data.callSid as string);
          break;
        case 'hand_raised':
          handlers.onHandRaised({
            callSid: data.callSid as string,
            queuePos: data.queuePos as number,
          });
          break;
        case 'hand_lowered':
          handlers.onHandLowered(data.callSid as string);
          break;
        case 'conference_started':
          handlers.onConferenceStarted({
            conferenceSid: data.conferenceSid as string,
            startTime: data.startTime as number,
          });
          break;
        case 'mute_all':
          handlers.onMuteAll();
          break;
        case 'conference_ended':
          handlers.onConferenceEnded();
          break;
      }
    });

    // Activity log events
    socket.on('activity', (event: ActivityEvent) => {
      handlers.onActivity(event);
    });

    // Real-time transcript events
    socket.on('transcript', (entry: TranscriptEntry) => {
      handlers.onTranscript(entry);
    });

    // Conversational Intelligence results
    socket.on('ci_result', (result: CIResult) => {
      handlers.onCIResult(result);
    });

    return () => {
      socket.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return socketRef;
}
