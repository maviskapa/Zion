import { useCallback, useEffect, useRef, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type NetworkDisruptionReason =
  | 'offline'
  | 'slow_network'
  | 'ws_disrupted'
  | 'stream_stalled'
  | 'server_unreachable';

export interface NetworkDisruptionInfo {
  reason: NetworkDisruptionReason;
  title: string;
  detail: string;
  latencyMs: number | null;
  effectiveType: string | null;
  detectedAt: number;
}

interface NetworkConnectionLike extends EventTarget {
  effectiveType?: string;
  rtt?: number;
  downlink?: number;
  saveData?: boolean;
}

const DISRUPTION_EVENT = 'zoin:network-disruption';
const RECOVERED_EVENT = 'zoin:network-recovered';

export function reportNetworkDisruption(
  reason: NetworkDisruptionReason,
  detail?: string,
  title?: string
) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(DISRUPTION_EVENT, {
      detail: { reason, detail, title },
    })
  );
}

export function reportNetworkRecovered() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(RECOVERED_EVENT));
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return { isInstallable: Boolean(deferredPrompt), isInstalled, isIOS, install };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  return isOnline;
}

export function useNetworkMonitor() {
  const isOnline = useOnlineStatus();
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [effectiveType, setEffectiveType] = useState<string | null>(() => {
    if (typeof navigator === 'undefined') return null;
    const conn = (navigator as unknown as { connection?: NetworkConnectionLike }).connection;
    return conn?.effectiveType || null;
  });
  const [checking, setChecking] = useState(false);
  const [disruption, setDisruption] = useState<NetworkDisruptionInfo | null>(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return {
        reason: 'offline',
        title: 'No Internet Connection',
        detail: 'Your device is offline. Live radio, call-in studio, and wallet sync will resume automatically once signal returns.',
        latencyMs: null,
        effectiveType: null,
        detectedAt: Date.now(),
      };
    }
    return null;
  });
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const disruptionRef = useRef<NetworkDisruptionInfo | null>(disruption);
  disruptionRef.current = disruption;

  const probeHealth = useCallback(async (manual = false) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setDisruption({
        reason: 'offline',
        title: 'Network Disconnected',
        detail: 'Mobile data or Wi-Fi dropped. Check your connection or reconnect when ready.',
        latencyMs: null,
        effectiveType: null,
        detectedAt: Date.now(),
      });
      if (manual) setDismissedAt(null);
      return false;
    }

    setChecking(true);
    const started = performance.now();
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(`/api/health?t=${Date.now()}`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      const rtt = Math.round(performance.now() - started);
      setLatencyMs(rtt);
      if (!res.ok) throw new Error(`Studio server status ${res.status}`);

      const conn = (navigator as unknown as { connection?: NetworkConnectionLike }).connection;
      const eff = conn?.effectiveType || null;
      setEffectiveType(eff);

      if (rtt > 2600 || eff === 'slow-2g') {
        setDisruption({
          reason: 'slow_network',
          title: 'Weak or Congested Network',
          detail: `High studio latency detected (${rtt}ms${eff ? ` · ${eff.toUpperCase()}` : ''}). Switch to 20k Data Saver for uninterrupted radio & call-in audio.`,
          latencyMs: rtt,
          effectiveType: eff,
          detectedAt: Date.now(),
        });
        return false;
      }

      setDisruption(null);
      setDismissedAt(null);
      return true;
    } catch {
      const conn = (navigator as unknown as { connection?: NetworkConnectionLike }).connection;
      const eff = conn?.effectiveType || null;
      setEffectiveType(eff);
      setDisruption({
        reason: navigator.onLine ? 'server_unreachable' : 'offline',
        title: navigator.onLine ? 'Network Disruption Detected' : 'No Internet Connection',
        detail: navigator.onLine
          ? 'Connection to the Zoin broadcast server timed out or dropped packets. Retrying live studio link...'
          : 'Your device lost connectivity. Live audio and studio lines will reconnect as soon as your network stabilizes.',
        latencyMs: null,
        effectiveType: eff,
        detectedAt: Date.now(),
      });
      if (manual) setDismissedAt(null);
      return false;
    } finally {
      window.clearTimeout(timer);
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (!isOnline) {
      setDismissedAt(null);
      setDisruption({
        reason: 'offline',
        title: 'No Internet Connection',
        detail: 'Your device went offline. Live radio, call-in mic, and wallet updates are paused until network returns.',
        latencyMs: null,
        effectiveType,
        detectedAt: Date.now(),
      });
      return;
    }
    if (disruptionRef.current?.reason === 'offline') {
      void probeHealth(false);
    }
  }, [isOnline, effectiveType, probeHealth]);

  useEffect(() => {
    const conn = (navigator as unknown as { connection?: NetworkConnectionLike }).connection;
    if (!conn?.addEventListener) return;
    const onConnChange = () => {
      const eff = conn.effectiveType || null;
      setEffectiveType(eff);
      if (eff === 'slow-2g' || (typeof conn.rtt === 'number' && conn.rtt > 2400)) {
        setDismissedAt(null);
        setDisruption({
          reason: 'slow_network',
          title: 'Disrupting Network Speed',
          detail: `Your network shifted to ${eff || 'very slow'} (${conn.rtt || '>2000'}ms latency). Switching to 20k Data Saver keeps your stream smooth.`,
          latencyMs: typeof conn.rtt === 'number' ? conn.rtt : null,
          effectiveType: eff,
          detectedAt: Date.now(),
        });
      } else if (disruptionRef.current?.reason === 'slow_network' && eff && eff !== 'slow-2g') {
        void probeHealth(false);
      }
    };
    conn.addEventListener('change', onConnChange);
    return () => conn.removeEventListener('change', onConnChange);
  }, [probeHealth]);

  useEffect(() => {
    const onCustomDisruption = (e: Event) => {
      const detailObj = (e as CustomEvent<{ reason?: NetworkDisruptionReason; detail?: string; title?: string }>).detail || {};
      const reason = detailObj.reason || 'ws_disrupted';
      const defaultTitles: Record<NetworkDisruptionReason, string> = {
        offline: 'No Internet Connection',
        slow_network: 'Weak Network Signal',
        ws_disrupted: 'Live Studio Line Interrupted',
        stream_stalled: 'Radio Stream Buffering',
        server_unreachable: 'Studio Connection Disrupted',
      };
      const defaultDetails: Record<NetworkDisruptionReason, string> = {
        offline: 'Your device is offline.',
        slow_network: 'High packet latency is affecting studio audio.',
        ws_disrupted: 'Network instability interrupted the live call-in line. Tap Reconnect or switch to 20k Saver.',
        stream_stalled: 'Live radio audio stalled due to network disruption. Reconnecting stream buffer...',
        server_unreachable: 'Could not reach the Zoin studio servers cleanly.',
      };
      setDismissedAt(null);
      setDisruption({
        reason,
        title: detailObj.title || defaultTitles[reason],
        detail: detailObj.detail || defaultDetails[reason],
        latencyMs,
        effectiveType,
        detectedAt: Date.now(),
      });
    };
    const onRecovered = () => {
      setDisruption(null);
      setDismissedAt(null);
    };
    window.addEventListener(DISRUPTION_EVENT, onCustomDisruption);
    window.addEventListener(RECOVERED_EVENT, onRecovered);
    return () => {
      window.removeEventListener(DISRUPTION_EVENT, onCustomDisruption);
      window.removeEventListener(RECOVERED_EVENT, onRecovered);
    };
  }, [latencyMs, effectiveType]);

  // Automatic background recovery polling while disrupted
  useEffect(() => {
    if (!disruption) return;
    const id = window.setInterval(() => {
      if (navigator.onLine) {
        void probeHealth(false);
      }
    }, 8000);
    return () => window.clearInterval(id);
  }, [disruption, probeHealth]);

  const showOverlay = Boolean(disruption && (!dismissedAt || disruption.detectedAt > dismissedAt));

  return {
    isOnline,
    latencyMs,
    effectiveType,
    checking,
    disruption,
    showOverlay,
    probeHealth,
    dismissOverlay: () => setDismissedAt(Date.now()),
    clearDisruption: () => {
      setDisruption(null);
      setDismissedAt(null);
    },
  };
}

