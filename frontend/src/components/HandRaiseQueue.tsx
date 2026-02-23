import { Participant } from '../types';

const API = 'http://localhost:3001';

interface Props {
  queue: string[];
  participants: Record<string, Participant>;
}

export default function HandRaiseQueue({ queue, participants }: Props) {
  async function handleApprove(callSid: string) {
    await fetch(`${API}/api/unmute/${callSid}`, { method: 'POST' });
  }

  async function handleDismiss(callSid: string) {
    await fetch(`${API}/api/dismiss-hand/${callSid}`, { method: 'POST' });
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6">
      <h2 className="text-lg font-bold text-primary mb-4">
        Hand-Raise Queue
        {queue.length > 0 && (
          <span className="ml-2 text-xs font-semibold bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">
            {queue.length}
          </span>
        )}
      </h2>

      {queue.length === 0 ? (
        <p className="text-gray-400 text-sm text-center py-6">
          No raised hands
        </p>
      ) : (
        <div className="space-y-2">
          {queue.map((callSid, idx) => {
            const p = participants[callSid];
            if (!p) return null;

            return (
              <div
                key={callSid}
                className="flex items-center gap-3 p-3 rounded-lg border border-amber-200 bg-amber-50"
              >
                {/* Queue position */}
                <span className="flex-shrink-0 w-7 h-7 rounded-full bg-amber-500 text-white text-xs font-bold flex items-center justify-center">
                  {idx + 1}
                </span>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <span className="font-semibold text-sm">
                    {p.displayName}
                  </span>
                  <div className="text-xs text-gray-400">
                    {p.callerId}
                    {p.handRaisedAt && (
                      <span className="ml-2">
                        raised at{' '}
                        {new Date(p.handRaisedAt).toLocaleTimeString()}
                      </span>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <button
                  onClick={() => handleApprove(callSid)}
                  className="px-3 py-1.5 text-xs font-semibold bg-green-600 text-white rounded-md hover:bg-green-700 transition"
                >
                  Approve (Unmute)
                </button>
                <button
                  onClick={() => handleDismiss(callSid)}
                  className="px-3 py-1.5 text-xs font-semibold bg-gray-200 text-gray-700 rounded-md hover:bg-gray-300 transition"
                >
                  Dismiss
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
