const API = 'http://localhost:3001';

function formatDuration(ms: number): string {
  const totalSecs = Math.floor(ms / 1000);
  const h = Math.floor(totalSecs / 3600);
  const m = Math.floor((totalSecs % 3600) / 60);
  const s = totalSecs % 60;
  if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

interface Props {
  conferenceSid: string | null;
  startTime: number | null;
  participantCount: number;
  now: number;
}

export default function ConferenceControls({
  conferenceSid,
  startTime,
  participantCount,
  now,
}: Props) {
  async function handleMuteAll() {
    await fetch(`${API}/api/mute-all`, { method: 'POST' });
  }

  async function handlePromptAllHandRaise() {
    await fetch(`${API}/api/prompt-all-hand-raise`, { method: 'POST' });
  }

  async function handleEndConference() {
    if (window.confirm('End the conference for all participants?')) {
      await fetch(`${API}/api/end-conference`, { method: 'POST' });
    }
  }

  return (
    <div className="bg-primary rounded-xl p-6 text-white">
      <h2 className="text-lg font-bold mb-4">Conference Controls</h2>

      {/* Status indicators */}
      <div className="grid grid-cols-3 gap-4 mb-6">
        <div className="text-center">
          <div className="text-2xl font-bold">{participantCount}</div>
          <div className="text-xs text-gray-400 uppercase tracking-wide">
            Participants
          </div>
        </div>
        <div className="text-center">
          <div className="text-2xl font-bold tabular-nums">
            {startTime ? formatDuration(now - startTime) : '--:--'}
          </div>
          <div className="text-xs text-gray-400 uppercase tracking-wide">
            Duration
          </div>
        </div>
        <div className="text-center">
          <div
            className={`text-2xl font-bold ${
              conferenceSid ? 'text-green-400' : 'text-gray-500'
            }`}
          >
            {conferenceSid ? 'LIVE' : 'IDLE'}
          </div>
          <div className="text-xs text-gray-400 uppercase tracking-wide">
            Status
          </div>
        </div>
      </div>

      {/* Action buttons */}
      <div className="space-y-2">
        <button
          onClick={handleMuteAll}
          disabled={!conferenceSid}
          className="w-full py-2.5 text-sm font-semibold bg-accent2 rounded-lg hover:bg-accent2/80 transition disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Mute All Participants
        </button>
        <button
          onClick={handlePromptAllHandRaise}
          disabled={!conferenceSid}
          className="w-full py-2.5 text-sm font-semibold bg-amber-500 rounded-lg hover:bg-amber-600 transition disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Prompt All to Raise Hand
        </button>
        <button
          onClick={handleEndConference}
          disabled={!conferenceSid}
          className="w-full py-2.5 text-sm font-semibold bg-accent rounded-lg hover:bg-accent/80 transition disabled:opacity-40 disabled:cursor-not-allowed"
        >
          End Conference
        </button>
      </div>
    </div>
  );
}
