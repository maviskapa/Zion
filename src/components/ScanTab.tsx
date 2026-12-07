import React, { useEffect, useState } from 'react';
import { Camera, Upload, CheckCircle2, AlertTriangle, Clock, FileCheck2, WifiOff, Trash2 } from 'lucide-react';
import { BootstrapResponse } from '../types';

const OFFLINE_QUEUE_KEY = 'zoin_offline_receipts';

interface QueuedReceiptItem {
  id: string;
  imageDataUrl: string;
  capturedAt: string;
}

interface ScanTabProps {
  data: BootstrapResponse;
  token: string | null;
  lowData: boolean;
  onRefresh: () => void;
  onOpenAuth: (mode: 'login') => void;
}

interface ParsedLineItem {
  rawText: string;
  quantity: number;
  unitPriceKwacha: number;
  matchedProductName: string | null;
  matchedCampaignId: number | null;
}

interface SecurityCheckPreview {
  action: 'allow' | 'flag_review' | 'block_reject';
  severity: 'low' | 'medium' | 'high';
  isIncompleteReceiptNumber: boolean;
  isTornOrDamaged: boolean;
  flags: string[];
  matchedReceiptId: number | null;
  similarityScore: number;
  summaryReason: string | null;
}

interface PreviewResult {
  merchantName: string | null;
  receiptDate: string | null;
  receiptTime?: string | null;
  cashierName?: string | null;
  receiptNumber: string | null;
  totalKwacha: number | null;
  isClear: boolean;
  unclearReason: string | null;
  isTornOrDamaged?: boolean;
  isReceiptNumberIncomplete?: boolean;
  tamperWarnings?: string[];
  lineItems: ParsedLineItem[];
  matchedCampaignId: number | null;
  matchedUnits: number;
  securityCheck?: SecurityCheckPreview;
}

async function compressReceiptImage(file: File, lowData: boolean): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = lowData ? 800 : 1100;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', lowData ? 0.6 : 0.78));
      };
      img.onerror = () => reject(new Error('Could not read image'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to load file'));
    reader.readAsDataURL(file);
  });
}

export const ScanTab: React.FC<ScanTabProps> = ({ data, token, lowData, onRefresh, onOpenAuth }) => {
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [submittedState, setSubmittedState] = useState<{
    status: string;
    juzzupAwarded: number;
    reviewReason: string | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState<QueuedReceiptItem[]>(() => {
    try {
      const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
      return raw ? (JSON.parse(raw) as QueuedReceiptItem[]) : [];
    } catch {
      return [];
    }
  });
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onUp = () => setIsOnline(true);
    const onDown = () => setIsOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, []);

  const persistOfflineQueue = (items: QueuedReceiptItem[]) => {
    const capped = items.slice(0, 5);
    setOfflineQueue(capped);
    try {
      window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(capped));
    } catch {
      // ignore quota errors
    }
  };

  const saveCurrentOffline = (dataUrlToSave: string) => {
    const entry: QueuedReceiptItem = {
      id: `${Date.now()}`,
      imageDataUrl: dataUrlToSave,
      capturedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    persistOfflineQueue([entry, ...offlineQueue]);
    setImageDataUrl(null);
    setPreview(null);
    setError(null);
  };

  const user = data.userData?.user || null;
  const dailyScanCap = Number(data.settings.daily_scan_cap || 5);
  const scansToday = data.userData?.dailyUsage.scansToday || 0;
  const cardSurface = lowData ? 'glass-card-lowdata' : 'glass-card';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setPreview(null);
    setSubmittedState(null);
    try {
      const compressed = await compressReceiptImage(file, lowData);
      if (!navigator.onLine) {
        saveCurrentOffline(compressed);
        return;
      }
      setImageDataUrl(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process photo');
    }
  };

  const handleAnalyze = async (overrideImageUrl?: string, removeQueueId?: string) => {
    if (!token || !user) { onOpenAuth('login'); return; }
    const targetImg = overrideImageUrl || imageDataUrl;
    if (!targetImg) return;
    if (!navigator.onLine) {
      if (!removeQueueId) saveCurrentOffline(targetImg);
      setError('No internet inside store — slip saved to Offline Queue below for upload once you have signal.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/receipts/scan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ imageDataUrl: targetImg, previewOnly: true }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || 'Analysis failed');
      setImageDataUrl(targetImg);
      if (removeQueueId) {
        persistOfflineQueue(offlineQueue.filter((q) => q.id !== removeQueueId));
      }
      setPreview({
        ...out.extracted,
        matchedCampaignId: out.matchedCampaignId,
        matchedUnits: out.matchedUnits,
        securityCheck: out.securityCheck,
      });
    } catch (err) {
      if (!navigator.onLine && !removeQueueId) {
        saveCurrentOffline(targetImg);
      }
      setError(err instanceof Error ? err.message : 'Receipt reading failed');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    if (!token || !imageDataUrl) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/receipts/scan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ imageDataUrl, previewOnly: false }),
      });
      const out = await res.json();
      if (!res.ok) {
        if (out.flagged) {
          setPreview(null);
          setImageDataUrl(null);
          onRefresh();
        }
        throw new Error(out.error || 'Submission failed');
      }
      setSubmittedState({
        status: out.status,
        juzzupAwarded: out.juzzupAwarded,
        reviewReason: out.reviewReason,
      });
      setPreview(null);
      setImageDataUrl(null);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm receipt');
    } finally {
      setBusy(false);
    }
  };

  const securityStatus = preview?.securityCheck?.action || 'allow';
  const isSecurityBlocked = securityStatus === 'block_reject';
  const isSecurityFlagged = securityStatus === 'flag_review';

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-white">Scan a receipt</h1>
          <p className="text-xs text-[#B9AECB] mt-0.5">
            AI reads your till slip, verifies receipt integrity, matches participating brands, and awards Juzzup.
          </p>
        </div>
        <div className="font-mono-num text-xs text-white/80">
          Daily scans: <span className="text-orange-400 font-bold">{scansToday} / {dailyScanCap}</span>
        </div>
      </div>

      {!user ? (
        <div className={`${cardSurface} rounded-3xl p-6 text-center space-y-3`}>
          <p className="text-sm text-[#B9AECB]">Sign in to scan till slips and earn Juzzup rewards.</p>
          <button
            type="button"
            onClick={() => onOpenAuth('login')}
            className="min-h-[46px] px-6 rounded-xl bg-orange-500 text-slate-950 font-bold text-sm"
          >
            Sign in to scan
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-4">
            <div className={`${cardSurface} rounded-3xl p-5 space-y-4`}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="min-h-[52px] rounded-2xl bg-orange-500 text-slate-950 font-bold text-sm px-4 flex items-center justify-center gap-2 cursor-pointer hover:bg-orange-400 ios-press">
                  <Camera className="h-4 w-4" />
                  <span>Take receipt photo</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>

                <label className="min-h-[52px] rounded-2xl border border-white/15 bg-white/5 text-white font-semibold text-sm px-4 flex items-center justify-center gap-2 cursor-pointer hover:bg-white/10 ios-press">
                  <Upload className="h-4 w-4" />
                  <span>Choose from gallery</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              </div>

              {error && (
                <div className="rounded-2xl border border-rose-400/35 bg-rose-500/15 p-3.5 text-xs text-rose-200 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-rose-300 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {submittedState && (
                <div
                  className={`rounded-2xl border p-4 text-sm space-y-1 ${
                    submittedState.status === 'approved'
                      ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-100'
                      : 'border-amber-400/35 bg-amber-500/15 text-amber-100'
                  }`}
                >
                  <div className="font-bold flex items-center gap-2">
                    {submittedState.status === 'approved' ? (
                      <>
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        <span>Receipt verified — +{submittedState.juzzupAwarded} Juzzup awarded!</span>
                      </>
                    ) : (
                      <>
                        <Clock className="h-4 w-4 text-amber-300" />
                        <span>Submitted — Flagged for review</span>
                      </>
                    )}
                  </div>
                  {submittedState.reviewReason && (
                    <p className="text-xs opacity-90">{submittedState.reviewReason}</p>
                  )}
                </div>
              )}

              {imageDataUrl && !preview && (
                <div className="space-y-3">
                  <div className="overflow-hidden rounded-2xl border border-white/10 max-h-64 bg-black/40 flex items-center justify-center">
                    <img
                      src={imageDataUrl}
                      alt="Receipt preview"
                      className="max-h-64 object-contain"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleAnalyze()}
                      disabled={busy}
                      className="flex-1 min-h-[48px] rounded-2xl bg-gradient-to-r from-orange-500 to-emerald-500 text-slate-950 font-bold text-sm disabled:opacity-50"
                    >
                      {busy ? 'Reading & verifying receipt...' : 'Read receipt & match products'}
                    </button>
                    <button
                      type="button"
                      onClick={() => saveCurrentOffline(imageDataUrl)}
                      className="min-h-[48px] px-3.5 rounded-2xl border border-white/15 bg-white/5 text-xs font-semibold text-white/85 hover:bg-white/10 whitespace-nowrap"
                      title="Save slip locally if store signal is weak"
                    >
                      Save for later
                    </button>
                  </div>
                </div>
              )}

              {offlineQueue.length > 0 && (
                <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-amber-200 flex items-center gap-1.5">
                      <WifiOff className="h-3.5 w-3.5" />
                      Offline Slip Queue ({offlineQueue.length})
                    </span>
                    <span className="text-[11px] text-white/65">
                      {isOnline ? 'Signal restored — ready to verify' : 'Waiting for signal'}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {offlineQueue.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-2 rounded-xl bg-black/35 px-3 py-2 text-xs">
                        <span className="text-white/80">Captured at {item.capturedAt}</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={!isOnline || busy}
                            onClick={() => void handleAnalyze(item.imageDataUrl, item.id)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 font-bold disabled:opacity-45"
                          >
                            Verify Now
                          </button>
                          <button
                            type="button"
                            aria-label="Remove offline slip"
                            onClick={() => persistOfflineQueue(offlineQueue.filter((q) => q.id !== item.id))}
                            className="p-1.5 rounded-lg text-white/60 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {preview && (
                <div className="space-y-4 border-t border-white/10 pt-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                      <FileCheck2 className="h-4 w-4 text-emerald-400" />
                      Confirm extracted details
                    </h3>
                    <span
                      className={`text-xs font-semibold ${
                        isSecurityBlocked
                          ? 'text-rose-400'
                          : isSecurityFlagged || !preview.isClear
                          ? 'text-amber-300'
                          : 'text-emerald-400'
                      }`}
                    >
                      {isSecurityBlocked
                        ? 'Blocked — Security match'
                        : isSecurityFlagged
                        ? 'Flagged — Incomplete or damaged'
                        : preview.isClear
                        ? 'Clear scan'
                        : 'Unclear — will go to review'}
                    </span>
                  </div>

                  {(isSecurityBlocked || isSecurityFlagged) && preview.securityCheck && (
                    <div
                      className={`rounded-2xl border p-3.5 text-xs space-y-1.5 ${
                        isSecurityBlocked
                          ? 'border-rose-400/45 bg-rose-500/15 text-rose-100'
                          : 'border-amber-400/45 bg-amber-500/15 text-amber-100'
                      }`}
                    >
                      <div className="font-bold flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span>
                          {isSecurityBlocked
                            ? 'Receipt Cannot Be Accepted (Flagged)'
                            : 'Receipt Flagged for Verification'}
                        </span>
                      </div>
                      {preview.securityCheck.summaryReason && (
                        <p className="leading-relaxed">{preview.securityCheck.summaryReason}</p>
                      )}
                      {preview.securityCheck.flags.length > 0 && (
                        <ul className="list-disc pl-4 space-y-0.5 text-[11px] opacity-90">
                          {preview.securityCheck.flags.map((f, idx) => (
                            <li key={idx}>{f}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-white/5 rounded-2xl p-3.5">
                    <div>
                      <div className="text-white/50">Issuer / Merchant</div>
                      <div className="font-semibold text-white">{preview.merchantName || 'Unknown'}</div>
                    </div>
                    <div>
                      <div className="text-white/50">Date & Print Time</div>
                      <div className="font-mono-num text-white">
                        {preview.receiptDate || 'Unknown'}
                        {preview.receiptTime ? ` · ${preview.receiptTime}` : ''}
                      </div>
                    </div>
                    <div>
                      <div className="text-white/50">Cashier</div>
                      <div className="font-semibold text-white">{preview.cashierName || 'Not printed'}</div>
                    </div>
                    <div>
                      <div className="text-white/50">Receipt #</div>
                      <div className="font-mono-num text-white">{preview.receiptNumber || 'Missing / Torn'}</div>
                    </div>
                    <div>
                      <div className="text-white/50">Total</div>
                      <div className="font-mono-num font-bold text-emerald-400">
                        {preview.totalKwacha !== null ? `K${preview.totalKwacha.toFixed(2)}` : 'N/A'}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-white/80">Extracted line items</div>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {preview.lineItems.map((li, i) => (
                        <div
                          key={i}
                          className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs border ${
                            li.matchedCampaignId
                              ? 'border-orange-400/35 bg-orange-500/10 text-white'
                              : 'border-white/5 bg-white/5 text-white/70'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate font-medium">
                              {li.quantity}x {li.rawText}
                            </div>
                            {li.matchedProductName && (
                              <div className="text-[11px] text-orange-300 font-semibold">
                                Matched: {li.matchedProductName} (+{li.quantity} Juzzup)
                              </div>
                            )}
                          </div>
                          <span className="font-mono-num shrink-0">K{li.unitPriceKwacha.toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => { setPreview(null); setImageDataUrl(null); }}
                      className="min-h-[48px] px-4 rounded-2xl border border-white/15 bg-white/5 text-xs font-semibold text-white"
                    >
                      Retake
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirm}
                      disabled={busy}
                      className={`flex-1 min-h-[48px] rounded-2xl font-bold text-sm disabled:opacity-50 ${
                        isSecurityBlocked
                          ? 'bg-rose-500/25 border border-rose-400/45 text-rose-100 hover:bg-rose-500/35'
                          : isSecurityFlagged
                          ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                          : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                      }`}
                    >
                      {busy
                        ? 'Submitting...'
                        : isSecurityBlocked
                        ? 'Blocked — Record flagged attempt'
                        : isSecurityFlagged || !preview.isClear
                        ? 'Submit for security review'
                        : preview.matchedUnits > 0
                        ? `Confirm & claim +${preview.matchedUnits} Juzzup`
                        : 'Submit for admin review'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Receipt History */}
          <div className="lg:col-span-5">
            <div className={`${cardSurface} rounded-3xl p-5 space-y-3`}>
              <h2 className="font-display text-base font-bold text-white">Your recent receipts</h2>
              {!data.userData?.myReceipts.length ? (
                <p className="text-xs text-[#B9AECB]">No receipts scanned yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {data.userData.myReceipts.map((r) => (
                    <div key={r.id} className="border-b border-white/10 pb-2.5 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white truncate">
                          {r.merchant_name || 'Unidentified Store'}
                        </span>
                        <span
                          className={`font-semibold shrink-0 ${
                            r.status === 'approved'
                              ? 'text-emerald-400'
                              : r.status === 'rejected'
                              ? 'text-rose-400'
                              : 'text-amber-300'
                          }`}
                        >
                          {r.status === 'approved'
                            ? `+${r.juzzup_awarded} Juzzup`
                            : r.status === 'rejected'
                            ? 'Rejected (Flagged)'
                            : 'Under review'}
                        </span>
                      </div>
                      <div className="text-white/55 font-mono-num">
                        {r.receipt_date || r.created_at.slice(0, 10)}
                        {r.receipt_time ? ` ${r.receipt_time}` : ''} · #{r.receipt_number || 'N/A'}
                        {r.total_kwacha ? ` · K${r.total_kwacha.toFixed(2)}` : ''}
                        {r.cashier_name ? ` · ${r.cashier_name}` : ''}
                      </div>
                      {(r.security_flag_reason || (r.review_reason && r.status !== 'approved')) && (
                        <div className={`text-[11px] ${r.status === 'rejected' ? 'text-rose-300/90' : 'text-amber-200/80'}`}>
                          {r.security_flag_reason || r.review_reason}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
