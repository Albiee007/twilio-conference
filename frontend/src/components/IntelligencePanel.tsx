import { useState } from 'react';
import type { CIResult, CIOperatorResult } from '../types';

interface Props {
  ciResults: CIResult[];
}

function getSummary(operators: CIOperatorResult[]): string | null {
  const op = operators.find(
    o => o.operatorType === 'text-generation' || o.name.toLowerCase().includes('summar')
  );
  if (!op?.textGenerationResults) return null;
  // textGenerationResults may be a string or { result: string }
  if (typeof op.textGenerationResults === 'string') return op.textGenerationResults;
  return op.textGenerationResults.result || op.textGenerationResults.text || JSON.stringify(op.textGenerationResults);
}

function getSentiment(operators: CIOperatorResult[]): { label: string; confidence: number } | null {
  const op = operators.find(
    o => o.name.toLowerCase().includes('sentiment')
  );
  if (!op?.predictedLabel) return null;
  return { label: op.predictedLabel, confidence: op.predictedProbability ?? 0 };
}

function getDetections(operators: CIOperatorResult[]): { name: string; label: string; confidence: number }[] {
  return operators
    .filter(o => o.predictedLabel && !o.name.toLowerCase().includes('sentiment') && o.operatorType !== 'text-generation')
    .map(o => ({
      name: o.name.replace(/-/g, ' ').replace(/_/g, ' '),
      label: o.predictedLabel!,
      confidence: o.predictedProbability ?? 0,
    }));
}

function getEntities(operators: CIOperatorResult[]): any[] {
  const op = operators.find(o => o.extractResults);
  if (!op?.extractResults) return [];
  if (Array.isArray(op.extractResults)) return op.extractResults;
  return [];
}

function sentimentColor(label: string): string {
  switch (label.toLowerCase()) {
    case 'positive': return 'bg-green-100 text-green-700';
    case 'negative': return 'bg-red-100 text-red-700';
    case 'mixed': return 'bg-yellow-100 text-yellow-700';
    default: return 'bg-gray-100 text-gray-600';
  }
}

export default function IntelligencePanel({ ciResults }: Props) {
  const [expandedIdx, setExpandedIdx] = useState<number | null>(
    ciResults.length > 0 ? ciResults.length - 1 : null
  );

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6">
      <h2 className="text-lg font-bold text-primary mb-4 flex items-center gap-2">
        Call Intelligence
        <span className="text-xs font-semibold bg-teal-100 text-teal-700 px-2 py-0.5 rounded-full">
          {ciResults.length} analysis{ciResults.length !== 1 ? 'es' : ''}
        </span>
      </h2>

      {ciResults.map((result, idx) => {
        const summary = getSummary(result.operators);
        const sentiment = getSentiment(result.operators);
        const detections = getDetections(result.operators);
        const entities = getEntities(result.operators);
        const isExpanded = expandedIdx === idx;

        return (
          <div key={result.transcriptSid} className="mb-3 last:mb-0 border border-gray-100 rounded-lg">
            <button
              onClick={() => setExpandedIdx(isExpanded ? null : idx)}
              className="w-full text-left px-4 py-3 flex items-center justify-between hover:bg-gray-50 rounded-lg transition-colors"
            >
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-gray-700">
                  Transcript ...{result.transcriptSid.slice(-8)}
                </span>
                <span className="text-xs text-gray-400">
                  {new Date(result.timestamp).toLocaleTimeString()}
                </span>
                {sentiment && (
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${sentimentColor(sentiment.label)}`}>
                    {sentiment.label}
                  </span>
                )}
              </div>
              <svg
                className={`w-4 h-4 text-gray-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                fill="none" viewBox="0 0 24 24" stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            {isExpanded && (
              <div className="px-4 pb-4 space-y-4">
                {/* Summary */}
                {summary && (
                  <div>
                    <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Summary</h3>
                    <p className="text-sm text-gray-700 leading-relaxed">{summary}</p>
                  </div>
                )}

                {/* Sentiment */}
                {sentiment && (
                  <div>
                    <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Sentiment</h3>
                    <div className="flex items-center gap-2">
                      <span className={`text-sm font-semibold px-3 py-1 rounded-full ${sentimentColor(sentiment.label)}`}>
                        {sentiment.label}
                      </span>
                      <span className="text-xs text-gray-400">
                        {(sentiment.confidence * 100).toFixed(0)}% confidence
                      </span>
                    </div>
                  </div>
                )}

                {/* Detections */}
                {detections.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Detections</h3>
                    <div className="flex flex-wrap gap-2">
                      {detections.map((d, i) => (
                        <span
                          key={i}
                          className={`text-xs font-medium px-2 py-1 rounded-full ${
                            d.label.toLowerCase() === 'true' || d.label.toLowerCase() === 'yes' || d.label.toLowerCase() === 'detected'
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-gray-100 text-gray-500'
                          }`}
                        >
                          {d.name}: {d.label}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Entities */}
                {entities.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Entities</h3>
                    <div className="flex flex-wrap gap-2">
                      {entities.map((e: any, i: number) => (
                        <span
                          key={i}
                          className="text-xs bg-blue-50 text-blue-700 px-2 py-1 rounded-full"
                        >
                          {e.type || e.Type}: {e.text || e.Text || e.value || JSON.stringify(e)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* CI Transcript Sentences */}
                {result.sentences.length > 0 && (
                  <details className="group">
                    <summary className="text-xs font-semibold text-gray-500 uppercase tracking-wide cursor-pointer hover:text-gray-700">
                      CI Transcript ({result.sentences.length} sentences)
                    </summary>
                    <div className="mt-2 max-h-48 overflow-y-auto space-y-1">
                      {result.sentences.map((s, i) => (
                        <div key={i} className="flex gap-2 text-xs">
                          <span className="text-gray-400 tabular-nums flex-shrink-0 w-10">
                            {typeof s.startTime === 'number' ? `${s.startTime.toFixed(1)}s` : s.startTime}
                          </span>
                          <span className="text-gray-400 flex-shrink-0">
                            Ch{s.mediaChannel}
                          </span>
                          <span className="text-gray-700">{s.transcript}</span>
                        </div>
                      ))}
                    </div>
                  </details>
                )}

                {/* No data fallback */}
                {!summary && !sentiment && detections.length === 0 && entities.length === 0 && result.sentences.length === 0 && (
                  <p className="text-sm text-gray-400 text-center py-2">
                    No intelligence data available for this transcript.
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
