'use client';

import React, { useEffect, useState } from 'react';
import { Download, WifiOff, RefreshCw, Share } from 'lucide-react';

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface PwaState {
  isOnline: boolean;
  isStandalone: boolean;
  canInstallPrompt: boolean;
  isIosSafari: boolean;
  updateReady: boolean;
  triggerInstall: () => Promise<void>;
  applyUpdate: () => void;
}

export function usePwaState(): PwaState {
  const [isOnline, setIsOnline] = useState(true);
  const [isStandalone, setIsStandalone] = useState(false);
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isIosSafari, setIsIosSafari] = useState(false);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    setIsOnline(navigator.onLine);

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone ===
        true;
    setIsStandalone(standalone);

    const ua = window.navigator.userAgent;
    const ios =
      /iPad|iPhone|iPod/.test(ua) &&
      !('MSStream' in window) &&
      /Safari/.test(ua) &&
      !/CriOS|FxiOS|EdgiOS/.test(ua);
    setIsIosSafari(ios);

    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      setIsStandalone(true);
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    // Register Service Worker with scoped base path
    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        onControllerChange
      );
      navigator.serviceWorker
        .register(`${BASE_PATH}/sw.js`, { scope: `${BASE_PATH}/` })
        .then((reg) => {
          if (reg.waiting) {
            setWaitingWorker(reg.waiting);
          }
          reg.addEventListener('updatefound', () => {
            const next = reg.installing;
            if (!next) return;
            next.addEventListener('statechange', () => {
              if (
                next.state === 'installed' &&
                navigator.serviceWorker.controller
              ) {
                setWaitingWorker(next);
              }
            });
          });
        })
        .catch(() => {
          // Ignore SW registration failures on unsupported environments
        });
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener(
          'controllerchange',
          onControllerChange
        );
      }
    };
  }, []);

  const triggerInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  const applyUpdate = () => {
    if (!waitingWorker) {
      window.location.reload();
      return;
    }
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  };

  return {
    isOnline,
    isStandalone,
    canInstallPrompt: Boolean(installPrompt) && !isStandalone,
    isIosSafari: isIosSafari && !isStandalone,
    updateReady: Boolean(waitingWorker),
    triggerInstall,
    applyUpdate,
  };
}

interface PwaInstallButtonProps {
  pwa: PwaState;
  compact?: boolean;
}

export function PwaInstallButton({
  pwa,
  compact = false,
}: PwaInstallButtonProps) {
  const [showIosHint, setShowIosHint] = useState(false);

  if (pwa.isStandalone || (!pwa.canInstallPrompt && !pwa.isIosSafari)) {
    return null;
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          if (pwa.canInstallPrompt) {
            void pwa.triggerInstall();
          } else {
            setShowIosHint((v) => !v);
          }
        }}
        className="mc-input px-2 py-1.5 text-[10px] uppercase tracking-wider hover:opacity-80 cursor-pointer flex items-center gap-1.5 shrink-0"
        title="Zainstaluj jako aplikację PWA (tryb offline w terenie)"
      >
        <Download className="w-3.5 h-3.5" />
        {!compact && <span>pwa</span>}
      </button>

      {showIosHint && pwa.isIosSafari && (
        <div
          className="absolute right-0 mt-1.5 w-64 p-2.5 rounded-[2px] text-[10px] leading-relaxed z-[1400]"
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="font-bold uppercase mb-1 flex items-center gap-1.5">
            <Share className="w-3 h-3" />
            Instalacja na iOS / Safari
          </div>
          <p style={{ color: 'var(--text-secondary)' }}>
            Kliknij ikonę <strong>Udostępnij</strong> na pasku Safari, a następnie{' '}
            <strong>Dodaj do ekranu początkowego</strong>.
          </p>
          <button
            type="button"
            onClick={() => setShowIosHint(false)}
            className="mt-2 px-2 py-0.5 rounded-[2px] text-[9px] uppercase cursor-pointer"
            style={{
              background: 'var(--bg-surface-2)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            zamknij
          </button>
        </div>
      )}
    </div>
  );
}

interface PwaStatusBannersProps {
  pwa: PwaState;
}

export default function PwaStatusBanners({ pwa }: PwaStatusBannersProps) {
  if (pwa.isOnline && !pwa.updateReady) return null;

  return (
    <div className="space-y-2 no-print">
      {!pwa.isOnline && (
        <div
          className="mc-card px-3 py-2 flex flex-wrap items-center gap-2 text-[11px]"
          style={{
            background: 'var(--caution-bg)',
            borderColor: 'var(--caution-border)',
            color: 'var(--caution-text)',
          }}
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span className="font-bold uppercase tracking-wider">
            ● [offline] tryb terenowy
          </span>
          <span style={{ color: 'var(--text-secondary)' }}>
            · strefy PAŻP, zapisane mapy i ostatnia telemetria z pamięci lokalnej
          </span>
        </div>
      )}

      {pwa.updateReady && (
        <div
          className="mc-card px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
          style={{
            background: 'var(--bg-surface-2)',
            borderColor: 'var(--border-strong)',
          }}
        >
          <span className="flex items-center gap-2">
            <span className="font-bold uppercase" style={{ color: 'var(--go-text)' }}>
              ● [aktualizacja pwa]
            </span>
            <span style={{ color: 'var(--text-secondary)' }}>
              Dostępna jest nowa wersja aplikacji.
            </span>
          </span>
          <button
            type="button"
            onClick={pwa.applyUpdate}
            className="px-2.5 py-1 rounded-[2px] text-[10px] font-bold uppercase tracking-wider cursor-pointer flex items-center gap-1"
            style={{
              background: 'var(--accent)',
              color: 'var(--accent-fg)',
            }}
          >
            <RefreshCw className="w-3 h-3" />
            odśwież
          </button>
        </div>
      )}
    </div>
  );
}
