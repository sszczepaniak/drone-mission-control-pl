'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

export interface TerminalSelectOption {
  value: string;
  label: string;
  meta?: string;
  warn?: boolean;
  danger?: boolean;
}

interface TerminalSelectProps {
  value: string;
  options: TerminalSelectOption[];
  onChange: (value: string) => void;
  compact?: boolean;
  className?: string;
  ariaLabel?: string;
}

export default function TerminalSelect({
  value,
  options,
  onChange,
  compact = false,
  className = '',
  ariaLabel,
}: TerminalSelectProps) {
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(() =>
    Math.max(
      0,
      options.findIndex((o) => o.value === value)
    )
  );
  const wrapperRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (open) {
      const idx = options.findIndex((o) => o.value === value);
      setHighlightIdx(idx >= 0 ? idx : 0);
    }
  }, [open, options, value]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (
        e.key === 'ArrowDown' ||
        e.key === 'ArrowUp' ||
        e.key === 'Enter' ||
        e.key === ' '
      ) {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((i) => Math.min(options.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = options[highlightIdx];
      if (chosen) {
        onChange(chosen.value);
        setOpen(false);
      }
    }
  };

  return (
    <div ref={wrapperRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={handleKeyDown}
        className={`w-full flex items-center justify-between gap-2 text-left cursor-pointer rounded-[2px] transition ${
          compact ? 'px-2 py-1 text-[10px]' : 'px-2.5 py-1.5 text-[11px]'
        }`}
        style={{
          background: 'var(--bg-surface-2)',
          border: `1px solid ${open ? 'var(--text-primary)' : 'var(--border-subtle)'}`,
          color: selected?.danger
            ? 'var(--nogo-text)'
            : selected?.warn
              ? 'var(--caution-text)'
              : 'var(--text-primary)',
        }}
      >
        <span className="truncate min-w-0 font-medium">
          {selected?.label ?? value}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
          style={{ color: 'var(--text-muted)' }}
        />
      </button>

      {open && (
        <ul
          role="listbox"
          className="absolute left-0 z-[1300] mt-1 min-w-full w-max max-w-[min(440px,calc(100vw-2rem))] max-h-72 overflow-y-auto rounded-[2px] py-0.5"
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
          }}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isHighlighted = idx === highlightIdx;
            const color = opt.danger
              ? 'var(--nogo-text)'
              : opt.warn
                ? 'var(--caution-text)'
                : isSelected
                  ? 'var(--text-primary)'
                  : 'var(--text-secondary)';
            return (
              <li
                key={opt.value}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setHighlightIdx(idx)}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className="px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-4 cursor-pointer whitespace-nowrap"
                style={{
                  background: isHighlighted ? 'var(--bg-surface-2)' : 'transparent',
                  color,
                  fontWeight: isSelected ? 700 : 400,
                }}
              >
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-2.5 inline-block shrink-0 font-bold"
                    style={{
                      color: isSelected ? 'var(--text-primary)' : 'transparent',
                    }}
                  >
                    ›
                  </span>
                  <span>{opt.label}</span>
                </span>
                {opt.meta && (
                  <span
                    className="text-[10px] shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {opt.meta}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
