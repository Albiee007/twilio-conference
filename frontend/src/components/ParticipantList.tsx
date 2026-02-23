import { Participant } from '../types';

const API = 'http://localhost:3001';

function formatDuration(ms: number): string {
  const secs = Math.floor(ms / 1000);
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

interface Props {
  participants: Record<string, Participant>;
  now: number;
}

export default function ParticipantList({ participants, now }: Props) {
  const list = Object.values(participants);

  async function handleMute(callSid: string) {
    await fetch(`${API}/api/mute/${callSid}`, { method: 'POST' });
  }

  async function handleUnmute(callSid: string) {
    await fetch(`${API}/api/unmute/${callSid}`, { method: 'POST' });
  }

  async function handleKick(callSid: string) {
    await fetch(`${API}/api/kick/${callSid}`, { method: 'POST' });
  }

  async function handlePromptHandRaise(callSid: string) {
    await fetch(`${API}/api/prompt-hand-raise/${callSid}`, { method: 'POST' });
  }

  if (list.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <h2 className="text-lg font-bold text-primary mb-4">Participants</h2>
        <p className="text-gray-400 text-sm text-center py-8">
          No participants yet. Waiting for callers...
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6">
      <h2 className="text-lg font-bold text-primary mb-4">
        Participants
        <span className="ml-2 text-xs font-semibold bg-accent/10 text-accent px-2 py-0.5 rounded-full">
          {list.length}
        </span>
      </h2>

      <div className="space-y-2">
        {list.map((p) => (
          <div
            key={p.callSid}
            className={`flex items-center gap-3 p-3 rounded-lg border ${
              p.handRaised
                ? 'border-amber-300 bg-amber-50'
                : 'border-gray-100 bg-gray-50'
            }`}
          >
            {/* Status dot */}
            <div className="flex-shrink-0">
              <span
                className={`inline-block w-2.5 h-2.5 rounded-full ${
                  p.muted ? 'bg-red-400' : 'bg-green-500 animate-pulse-green'
                }`}
              />
            </div>

            {/* Info */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm truncate">
                  {p.displayName}
                </span>
                {p.handRaised && (
                  <span className="animate-bounce-hand text-lg" title="Hand raised">
                    &#9995;
                  </span>
                )}
              </div>
              <span className="text-xs text-gray-400">{p.callerId}</span>
            </div>

            {/* Duration */}
            <span className="text-xs text-gray-400 tabular-nums">
              {formatDuration(now - p.joinedAt)}
            </span>

            {/* Mute status */}
            <span
              className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                p.muted
                  ? 'bg-red-100 text-red-700'
                  : 'bg-green-100 text-green-700'
              }`}
            >
              {p.muted ? 'Muted' : 'Speaking'}
            </span>

            {/* Actions */}
            <div className="flex gap-1.5">
              {p.muted ? (
                <button
                  onClick={() => handleUnmute(p.callSid)}
                  className="px-3 py-1 text-xs font-semibold bg-green-600 text-white rounded-md hover:bg-green-700 transition"
                >
                  Unmute
                </button>
              ) : (
                <button
                  onClick={() => handleMute(p.callSid)}
                  className="px-3 py-1 text-xs font-semibold bg-gray-600 text-white rounded-md hover:bg-gray-700 transition"
                >
                  Mute
                </button>
              )}
              {!p.handRaised && (
                <button
                  onClick={() => handlePromptHandRaise(p.callSid)}
                  className="px-2 py-1 text-xs font-semibold bg-amber-100 text-amber-700 rounded-md hover:bg-amber-200 transition"
                  title="Prompt participant to raise hand via DTMF"
                >
                  Ask to Speak
                </button>
              )}
              <button
                onClick={() => handleKick(p.callSid)}
                className="px-2 py-1 text-xs font-semibold bg-red-100 text-red-600 rounded-md hover:bg-red-200 transition"
                title="Remove from conference"
              >
                Remove
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
