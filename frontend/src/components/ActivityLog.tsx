import { ActivityEvent } from '../types';

const eventLabels: Record<string, { label: string; color: string }> = {
  participant_joined: { label: 'Joined', color: 'bg-green-100 text-green-700' },
  participant_left: { label: 'Left', color: 'bg-gray-100 text-gray-600' },
  participant_muted: { label: 'Muted', color: 'bg-red-100 text-red-600' },
  participant_unmuted: { label: 'Unmuted', color: 'bg-green-100 text-green-700' },
  hand_raised: { label: 'Hand Raised', color: 'bg-amber-100 text-amber-700' },
  hand_lowered: { label: 'Hand Lowered', color: 'bg-gray-100 text-gray-600' },
  hand_dismissed: { label: 'Dismissed', color: 'bg-gray-100 text-gray-600' },
  participant_kicked: { label: 'Removed', color: 'bg-red-100 text-red-700' },
  mute_all: { label: 'Mute All', color: 'bg-purple-100 text-purple-700' },
  conference_ended: { label: 'Ended', color: 'bg-red-100 text-red-700' },
};

interface Props {
  events: ActivityEvent[];
}

export default function ActivityLog({ events }: Props) {
  const reversed = [...events].reverse();

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6">
      <h2 className="text-lg font-bold text-primary mb-4">Activity Log</h2>

      {reversed.length === 0 ? (
        <p className="text-gray-400 text-sm text-center py-6">
          No activity yet
        </p>
      ) : (
        <div className="max-h-80 overflow-y-auto space-y-1.5">
          {reversed.map((evt) => {
            const meta = eventLabels[evt.type] || {
              label: evt.type,
              color: 'bg-gray-100 text-gray-600',
            };
            return (
              <div
                key={evt.id}
                className="flex items-center gap-2 text-xs py-1.5 border-b border-gray-50"
              >
                <span className="text-gray-400 tabular-nums w-16 flex-shrink-0">
                  {new Date(evt.timestamp).toLocaleTimeString()}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded font-semibold ${meta.color}`}
                >
                  {meta.label}
                </span>
                <span className="text-gray-600 truncate">
                  {evt.displayName}
                </span>
                {evt.detail && (
                  <span className="text-gray-400 truncate">
                    — {evt.detail}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
