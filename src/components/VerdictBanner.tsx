'use client';

import React from 'react';
import type { MissionEvaluationResult } from '@/types/mission';

interface VerdictBannerProps {
  evaluation: MissionEvaluationResult;
  locationName: string;
}

export default function VerdictBanner({
  evaluation,
  locationName,
}: VerdictBannerProps) {
  const {
    overallStatus,
    overallTitle,
    overallSubtitle,
    blockers,
    requiredActions,
    warnings,
    nextGoodWindow,
  } = evaluation;

  const statusColor =
    overallStatus === 'GO'
      ? 'var(--go-text)'
      : overallStatus === 'CAUTION'
        ? 'var(--caution-text)'
        : 'var(--nogo-text)';

  const shortTag =
    overallStatus === 'GO'
      ? 'GO'
      : overallStatus === 'CAUTION'
        ? 'CAUTION'
        : 'NO-GO';

  return (
    <section
      className="mc-card p-3.5 sm:p-4"
      style={{
        borderLeft: `3px solid ${statusColor}`,
      }}
    >
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="text-xs font-bold tracking-wider uppercase inline-flex items-center gap-1.5"
              style={{ color: statusColor }}
            >
              <span>●</span>
              <span>[{shortTag}]</span>
            </span>
            <h2 className="text-sm sm:text-base font-bold tracking-tight">
              {overallTitle.replace(/^(GO|CAUTION|NO-GO)\s*—\s*/, '')}
            </h2>
            <span
              className="text-[10px] px-1.5 py-0.5 rounded-[2px]"
              style={{
                background: 'var(--bg-surface-2)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--link)',
              }}
            >
              {locationName}
            </span>
          </div>
          <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            {overallSubtitle}
          </p>
        </div>

        <div className="flex flex-col items-start md:items-end gap-1 shrink-0 text-[10px]">
          {nextGoodWindow && overallStatus !== 'GO' && (
            <div style={{ color: 'var(--go-text)' }}>
              ● najbliższe okno GO: <strong>{nextGoodWindow}</strong>
            </div>
          )}
          <div style={{ color: 'var(--text-muted)' }}>
            weryfikacja i check-in: <strong style={{ color: 'var(--text-secondary)' }}>DroneTower (PAŻP)</strong>
          </div>
        </div>
      </div>

      {/* Blockers / Required Actions / Warnings */}
      {(blockers.length > 0 || requiredActions.length > 0 || warnings.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 mt-3">
          {blockers.length > 0 && (
            <div className="mc-subcard p-2.5 text-[11px]">
              <div
                className="font-bold uppercase text-[10px] tracking-wider mb-1"
                style={{ color: 'var(--nogo-text)' }}
              >
                ● blokery ({blockers.length})
              </div>
              <ul className="space-y-1" style={{ color: 'var(--text-primary)' }}>
                {blockers.slice(0, 5).map((b, i) => (
                  <li key={i} className="leading-snug">
                    - {b}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {requiredActions.length > 0 && (
            <div className="mc-subcard p-2.5 text-[11px]">
              <div
                className="font-bold uppercase text-[10px] tracking-wider mb-1"
                style={{ color: 'var(--caution-text)' }}
              >
                ● wymagane zgody ({requiredActions.length})
              </div>
              <ul className="space-y-1" style={{ color: 'var(--text-primary)' }}>
                {requiredActions.slice(0, 5).map((a, i) => (
                  <li key={i} className="leading-snug">
                    - {a}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {warnings.length > 0 && (
            <div className="mc-subcard p-2.5 text-[11px]">
              <div
                className="font-bold uppercase text-[10px] tracking-wider mb-1"
                style={{ color: 'var(--caution-text)' }}
              >
                ● ostrzeżenia ({warnings.length})
              </div>
              <ul className="space-y-1" style={{ color: 'var(--text-secondary)' }}>
                {warnings.slice(0, 5).map((w, i) => (
                  <li key={i} className="leading-snug">
                    - {w}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
