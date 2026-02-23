import { useEffect, useRef } from 'react';
import { TranscriptEntry } from '../types';

interface Props {
  transcript: TranscriptEntry[];
  interimLine: TranscriptEntry | null;
}

export default function LiveTranscript({ transcript, interimLine }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when new transcript entries arrive
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [transcript, interimLine]);

  const hasContent = transcript.length > 0 || interimLine;

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6">
      <h2 className="text-lg font-bold text-primary mb-4 flex items-center gap-2">
        Live Transcript
        {interimLine && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold bg-blue-100 text-blue-600 px-2 py-0.5 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
            Listening
          </span>
        )}
      </h2>

      {!hasContent ? (
        <p className="text-gray-400 text-sm text-center py-6">
          No transcript yet. Transcript will appear when participants speak.
        </p>
      ) : (
        <div
          ref={scrollRef}
          className="max-h-96 overflow-y-auto space-y-2"
        >
          {transcript.map((entry) => (
            <div key={entry.id} className="flex gap-2 text-sm">
              <span className="text-gray-400 tabular-nums flex-shrink-0 w-16 text-xs pt-0.5">
                {new Date(entry.timestamp).toLocaleTimeString()}
              </span>
              <span className="font-semibold text-primary flex-shrink-0">
                {entry.displayName}:
              </span>
              <span className="text-gray-700">{entry.text}</span>
            </div>
          ))}

          {/* Interim (in-progress) transcription line */}
          {interimLine && (
            <div className="flex gap-2 text-sm opacity-60">
              <span className="text-gray-400 tabular-nums flex-shrink-0 w-16 text-xs pt-0.5">
                {new Date(interimLine.timestamp).toLocaleTimeString()}
              </span>
              <span className="font-semibold text-primary flex-shrink-0">
                {interimLine.displayName}:
              </span>
              <span className="text-gray-500 italic">{interimLine.text}...</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
