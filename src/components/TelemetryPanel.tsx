'use client';

import React, { useState } from 'react';
import {
  Wind,
  Thermometer,
  Sun,
  CloudRain,
  Zap,
  Satellite,
  Radio,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type {
  EvaluationStatus,
  FactorAssessment,
  HourlyWindowEvaluation,
} from '@/types/mission';

interface TelemetryPanelProps {
  factors: FactorAssessment[];
  hourlyWindows: HourlyWindowEvaluation[];
}

function statusMeta(status: EvaluationStatus) {
  if (status === 'GO') {
    return {
      color: 'var(--go-text)',
      border: 'var(--go-border)',
      label: 'GO',
    };
  }
  if (status === 'CAUTION') {
    return {
      color: 'var(--caution-text)',
      border: 'var(--caution-border)',
      label: 'UWAGA',
    };
  }
  return {
    color: 'var(--nogo-text)',
    border: 'var(--nogo-border)',
    label: 'NO-GO',
  };
}

function getIcon(id: FactorAssessment['id']) {
  switch (id) {
    case 'wind':
      return Wind;
    case 'temperature':
      return Thermometer;
    case 'kp':
      return Sun;
    case 'precipitation_fog':
      return CloudRain;
    case 'thunderstorm':
      return Zap;
    case 'gnss_jamming':
      return Satellite;
    case 'gnss_spoofing':
      return ShieldAlert;
    case 'rc_jamming':
      return Radio;
    default:
      return Satellite;
  }
}

export default function TelemetryPanel({
  factors,
  hourlyWindows,
}: TelemetryPanelProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedHour, setSelectedHour] = useState<HourlyWindowEvaluation | null>(
    null
  );

  const primaryIds: FactorAssessment['id'][] = [
    'wind',
    'temperature',
    'kp',
    'precipitation_fog',
    'thunderstorm',
  ];
  const rfIds: FactorAssessment['id'][] = [
    'gnss_jamming',
    'gnss_spoofing',
    'rc_jamming',
  ];

  const primaryFactors = primaryIds
    .map((id) => factors.find((f) => f.id === id))
    .filter((f): f is FactorAssessment => Boolean(f));
  const rfFactors = rfIds
    .map((id) => factors.find((f) => f.id === id))
    .filter((f): f is FactorAssessment => Boolean(f));

  const renderCard = (f: FactorAssessment) => {
    const st = statusMeta(f.status);
    const Icon = getIcon(f.id);
    const isExpanded = expandedId === f.id;
    return (
      <div
        key={f.id}
        className="mc-card p-3 transition cursor-pointer hover:border-[var(--border-strong)]"
        style={{
          borderLeft: f.status === 'NO_GO' ? `2px solid ${st.color}` : undefined,
        }}
        onClick={() => setExpandedId(isExpanded ? null : f.id)}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <Icon
              className="w-3.5 h-3.5 mt-0.5 shrink-0"
              style={{ color: 'var(--text-muted)' }}
            />
            <div className="min-w-0">
              <div
                className="text-[10px] uppercase tracking-wider truncate"
                style={{ color: 'var(--text-muted)' }}
              >
                {f.title}
              </div>
              <div className="text-xs font-bold mt-0.5 truncate">
                {f.valueLabel}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <span
              className="text-[10px] font-bold"
              style={{ color: st.color }}
            >
              ● [{st.label}]
            </span>
            {isExpanded ? (
              <ChevronUp className="w-3 h-3" style={{ color: 'var(--text-muted)' }} />
            ) : (
              <ChevronDown className="w-3 h-3" style={{ color: 'var(--text-muted)' }} />
            )}
          </div>
        </div>

        <p
          className="text-[11px] mt-2 leading-relaxed"
          style={{ color: 'var(--text-secondary)' }}
        >
          {f.summary}
        </p>

        {/* Sharp terminal wind progress bar */}
        {f.id === 'wind' && f.metrics && typeof f.metrics.ratioPct === 'number' && (
          <div className="mt-2">
            <div
              className="h-[3px] w-full overflow-hidden"
              style={{ background: 'var(--bg-surface-3)' }}
            >
              <div
                className="h-full transition-all"
                style={{
                  width: `${Math.min(100, f.metrics.ratioPct)}%`,
                  background: st.color,
                }}
              />
            </div>
            <div
              className="flex justify-between text-[9px] mt-1"
              style={{ color: 'var(--text-muted)' }}
            >
              <span>limit: {f.metrics.ratioPct}%</span>
              <span>max: {f.metrics.limitMs} m/s</span>
            </div>
          </div>
        )}

        {isExpanded && (
          <div
            className="mt-2.5 pt-2 border-t text-[11px] space-y-1"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <ul className="space-y-1" style={{ color: 'var(--text-secondary)' }}>
              {f.details.map((d, idx) => (
                <li key={idx}>- {d}</li>
              ))}
            </ul>
            {f.recommendation && (
              <div
                className="p-2 mt-1.5 rounded-[2px]"
                style={{
                  background: 'var(--bg-surface-2)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <strong>zalecenie:</strong> {f.recommendation}
              </div>
            )}
            {f.sourceLabel && (
              <div className="text-[9px]" style={{ color: 'var(--text-muted)' }}>
                źródło: {f.sourceLabel}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-2.5">
      {/* 5 weather + Kp cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {primaryFactors.map(renderCard)}
      </div>

      {/* Dedicated GNSS / RF Interference section */}
      <div className="mc-card p-3">
        <div className="flex items-center justify-between mb-2">
          <h3
            className="text-[10px] font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            // zakłócenia gnss i transmisji rc
          </h3>
          <span className="text-[9px]" style={{ color: 'var(--text-muted)' }}>
            kliknij po szczegóły
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2">{rfFactors.map(renderCard)}</div>
      </div>

      {/* 24h Flight Window Timeline */}
      {hourlyWindows.length > 0 && (
        <div className="mc-card p-3">
          <div className="flex items-center justify-between mb-2">
            <h3
              className="text-[10px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--text-secondary)' }}
            >
              // okno lotowe 24h
            </h3>
            <span className="text-[9px]" style={{ color: 'var(--text-muted)' }}>
              kliknij godzinę
            </span>
          </div>
          <div className="grid grid-cols-12 sm:grid-cols-24 gap-[2px]">
            {hourlyWindows.map((w, i) => {
              const color =
                w.status === 'GO'
                  ? 'var(--go-text)'
                  : w.status === 'CAUTION'
                    ? 'var(--caution-text)'
                    : 'var(--nogo-text)';
              const isSelected = selectedHour?.time === w.time;
              return (
                <button
                  key={`${w.time}-${i}`}
                  type="button"
                  onClick={() => setSelectedHour(isSelected ? null : w)}
                  title={`${w.hourLabel} · ${w.status} · wiatr ${w.windMs}/${w.gustMs} m/s · ${w.tempC}°C`}
                  className="flex flex-col items-center gap-1 cursor-pointer group"
                >
                  <div
                    className="w-full h-5 transition-opacity"
                    style={{
                      background: color,
                      opacity: isSelected ? 1 : 0.72,
                      outline: isSelected ? '1px solid var(--text-primary)' : 'none',
                    }}
                  />
                  {i % 3 === 0 && (
                    <span className="text-[8px]" style={{ color: 'var(--text-muted)' }}>
                      {w.hourLabel.slice(0, 2)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {selectedHour && (
            <div
              className="mt-2 p-2 rounded-[2px] text-[10px] flex flex-wrap items-center justify-between gap-2"
              style={{
                background: 'var(--bg-surface-2)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div>
                <strong>{selectedHour.hourLabel}</strong> · wiatr{' '}
                <strong>{selectedHour.windMs}</strong>/{selectedHour.gustMs} m/s ·{' '}
                <strong>{selectedHour.tempC}°C</strong> · opad {selectedHour.precipMm}{' '}
                mm/h · vis {(selectedHour.visibilityM / 1000).toFixed(1)} km
              </div>
              {selectedHour.reasons.length > 0 ? (
                <span style={{ color: 'var(--caution-text)' }}>
                  {selectedHour.reasons.join(' · ')}
                </span>
              ) : (
                <span style={{ color: 'var(--go-text)' }}>● [GO]</span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
