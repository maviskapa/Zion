import React from 'react';
import { RefreshCw, Wifi, WifiOff, AlertTriangle, Radio, X } from 'lucide-react';
import { NetworkDisruptionInfo } from '../hooks/usePWAInstall';

interface NetworkOverlayProps {
  open: boolean;
  disruption: NetworkDisruptionInfo | null;
  lowData: boolean;
  checking: boolean;
  onRetry: () => void;
  onEnableLowData: () => void;
  onDismiss: () => void;
}

export const NetworkOverlay: React.FC<NetworkOverlayProps> = ({
  open,
  disruption,
  lowData,
  checking,
  onRetry,
  onEnableLowData,
  onDismiss,
}) => {
  if (!open || !disruption) return null;

  const isOffline = disruption.reason === 'offline';

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={disruption.title}
      className="fixed inset-0 z-[90] bg-[#07070C]/96 backdrop-blur-2xl flex flex-col justify-between text-white overflow-y-auto"
    >
      <div className="w-full max-w-4xl mx-auto px-5 pt-5 pb-3 flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-amber-300">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-400 animate-pulse" />
          <span>Zoin Live Network Monitor</span>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="min-h-[44px] min-w-[44px] px-3 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 flex items-center justify-center gap-1.5 text-xs font-semibold text-white ios-press"
          aria-label="Dismiss network alert"
        >
          <X className="h-4 w-4" />
          <span>Dismiss</span>
        </button>
      </div>

      <div className="flex-1 w-full max-w-lg mx-auto px-6 py-8 flex flex-col items-center justify-center text-center space-y-6">
        <div className="relative flex items-center justify-center">
          <div className="absolute h-32 w-32 rounded-full bg-amber-500/15 animate-ping" />
          <div
            className={`relative h-24 w-24 rounded-full border-2 flex items-center justify-center shadow-2xl ${
              isOffline
                ? 'border-rose-400/60 bg-rose-500/20 text-rose-200'
                : 'border-amber-400/60 bg-amber-500/20 text-amber-200'
            }`}
          >
            {isOffline ? <WifiOff className="h-10 w-10" /> : <AlertTriangle className="h-10 w-10" />}
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            {disruption.title}
          </h2>
          <p className="text-sm text-white/75 leading-relaxed max-w-md mx-auto">
            {disruption.detail}
          </p>
        </div>

        <div className="w-full grid grid-cols-3 gap-2.5 rounded-2xl bg-white/5 border border-white/10 p-3.5 text-left">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/50">Status</div>
            <div className={`text-xs font-bold mt-0.5 ${isOffline ? 'text-rose-300' : 'text-amber-300'}`}>
              {isOffline ? 'Offline' : 'Disrupted'}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/50">Latency</div>
            <div className="font-mono-num text-xs font-bold text-white mt-0.5">
              {disruption.latencyMs !== null ? `${disruption.latencyMs} ms` : 'Timeout'}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/50">Link</div>
            <div className="font-mono-num text-xs font-bold text-emerald-300 mt-0.5">
              {disruption.effectiveType ? disruption.effectiveType.toUpperCase() : lowData ? '20k Saver' : '64k HQ'}
            </div>
          </div>
        </div>

        <div className="w-full space-y-3">
          <button
            type="button"
            disabled={checking}
            onClick={onRetry}
            className="w-full min-h-[50px] rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-orange-500/20 disabled:opacity-60 ios-press"
          >
            <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? 'Testing Studio Signal...' : 'Test Signal & Reconnect Now'}</span>
          </button>

          {!lowData && (
            <button
              type="button"
              onClick={() => {
                onEnableLowData();
                onRetry();
              }}
              className="w-full min-h-[48px] rounded-2xl border border-emerald-400/45 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 font-bold text-sm flex items-center justify-center gap-2 ios-press"
            >
              <Radio className="h-4 w-4" />
              <span>Switch to 20k Data Saver (~150KB/min)</span>
            </button>
          )}

          <button
            type="button"
            onClick={onDismiss}
            className="w-full min-h-[46px] rounded-2xl border border-white/15 bg-white/5 hover:bg-white/10 text-white/80 font-semibold text-xs flex items-center justify-center gap-2 ios-press"
          >
            <Wifi className="h-3.5 w-3.5" />
            <span>Continue Watching Player While Auto-Retrying</span>
          </button>
        </div>
      </div>

      <div className="w-full max-w-4xl mx-auto px-5 pb-6 text-center text-[11px] text-white/45">
        Auto-reconnection runs continuously every few seconds until signal returns.
      </div>
    </div>
  );
};
