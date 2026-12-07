import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode, Ticket, Send, History, CheckCircle2, Clock, XCircle, Smartphone } from 'lucide-react';
import { BootstrapResponse } from '../types';
import { formatKwacha } from '../i18n';
import { detectZambianCarrier } from '../utils/zambiaPhone';

interface WalletTabProps {
  data: BootstrapResponse;
  token: string | null;
  lowData: boolean;
  onRefresh: () => void;
  onOpenAuth: (mode: 'login' | 'verify_phone') => void;
}

export const WalletTab: React.FC<WalletTabProps> = ({ data, token, lowData, onRefresh, onOpenAuth }) => {
  const user = data.userData?.user || null;
  const gbuzzPerKwacha = Number(data.settings.gbuzz_per_kwacha || 10);
  const minCashout = Number(data.settings.min_cashout_gbuzz || 50);

  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [receiptCode, setReceiptCode] = useState('');
  const [codeMessage, setCodeMessage] = useState<string | null>(null);
  const [provider, setProvider] = useState<'MTN' | 'AIRTEL'>('MTN');
  const [phone, setPhone] = useState(user?.phone || '+260');
  const [cashoutGbuzz, setCashoutGbuzz] = useState(String(minCashout));
  const [cashoutMsg, setCashoutMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const carrierInfo = useMemo(() => detectZambianCarrier(phone), [phone]);

  useEffect(() => {
    if (user?.phone) {
      setPhone(user.phone);
      const detected = detectZambianCarrier(user.phone);
      if (detected.carrier === 'MTN' || detected.carrier === 'AIRTEL') {
        setProvider(detected.carrier);
      }
    }
    if (user?.qr_token) {
      QRCode.toDataURL(user.qr_token, {
        width: 180,
        margin: 1,
        color: { dark: '#09090D', light: '#F5F5F7' },
      })
        .then(setQrDataUrl)
        .catch(() => {});
    }
  }, [user?.qr_token, user?.phone]);

  const handlePhoneChange = (val: string) => {
    setPhone(val);
    const detected = detectZambianCarrier(val);
    if (detected.carrier === 'MTN' || detected.carrier === 'AIRTEL') {
      setProvider(detected.carrier);
    }
  };

  const cardSurface = lowData ? 'glass-card-lowdata' : 'glass-card';

  if (!user || !token) {
    return (
      <div className={`${cardSurface} rounded-3xl p-8 text-center space-y-3`}>
        <h1 className="font-display text-2xl font-bold text-white">Your zoin wallet</h1>
        <p className="text-sm text-[#B9AECB]">Sign in to view your Juzzup & GBuzz balances, QR code, and mobile money cash-outs.</p>
        <button
          type="button"
          onClick={() => onOpenAuth('login')}
          className="min-h-[46px] px-6 rounded-xl bg-emerald-500 text-slate-950 font-bold text-sm"
        >
          Sign in
        </button>
      </div>
    );
  }

  const campaignBalances = data.userData?.campaignBalances || [];
  const totalJuzzup = campaignBalances.reduce((s, b) => s + b.juzzup_balance, 0);
  const totalCampGbuzz = campaignBalances.reduce((s, b) => s + b.gbuzz_balance, 0);
  const totalGbuzz = user.main_gbuzz_balance + totalCampGbuzz;

  const handleRedeemCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodeMessage(null);
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/receipts/redeem-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code: receiptCode }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || 'Code invalid');
      setCodeMessage(`+${out.juzzupAwarded} Juzzup added to campaign wallet!`);
      setReceiptCode('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Code failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCashout = async (e: React.FormEvent) => {
    e.preventDefault();
    setCashoutMsg(null);
    setError(null);
    if (user.phone_verified !== 1) {
      onOpenAuth('verify_phone');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/wallet/cashout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          provider,
          phone,
          gbuzzAmount: Number(cashoutGbuzz),
        }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || 'Cash-out failed');
      setCashoutMsg(`Requested K${out.kwachaAmount.toFixed(2)} to ${provider} ${phone}. Tracking below.`);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cash-out failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Wallet Balances */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className={`${cardSurface} rounded-3xl p-5`}>
          <div className="text-xs text-[#B9AECB]">Total GBuzz (Campaign + Main)</div>
          <div className="mt-1.5 font-mono-num text-3xl font-extrabold text-emerald-400">
            {totalGbuzz}
          </div>
          <div className="font-mono-num text-xs text-white/75 mt-0.5">
            {formatKwacha(totalGbuzz, gbuzzPerKwacha)} · Main wallet: {user.main_gbuzz_balance} GBuzz ({formatKwacha(user.main_gbuzz_balance, gbuzzPerKwacha)})
          </div>
        </div>

        <div className={`${cardSurface} rounded-3xl p-5`}>
          <div className="text-xs text-[#B9AECB]">Active Juzzup</div>
          <div className="mt-1.5 font-mono-num text-3xl font-extrabold text-orange-400">
            {totalJuzzup}
          </div>
          <div className="text-xs text-white/75 mt-0.5">
            Unlocks GBuzz earning on Zoin Radio
          </div>
        </div>

        <div className={`${cardSurface} rounded-3xl p-4 flex items-center gap-4`}>
          {qrDataUrl ? (
            <img src={qrDataUrl} alt="In-store customer QR" className="h-20 w-20 rounded-xl shrink-0" />
          ) : (
            <div className="h-20 w-20 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
              <QrCode className="h-8 w-8 text-white/60" />
            </div>
          )}
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white">In-store customer QR</div>
            <div className="font-mono-num text-[11px] text-white/60 truncate mt-0.5">{user.qr_token}</div>
            <div className="text-[11px] text-[#B9AECB] mt-1">Show at till or collection desk</div>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-400/30 bg-rose-500/15 p-3.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Per-Campaign Balances & Receipt Code */}
        <div className="lg:col-span-5 space-y-4">
          <div className={`${cardSurface} rounded-3xl p-5 space-y-3`}>
            <h2 className="font-display text-base font-bold text-white">Per-campaign balances</h2>
            {campaignBalances.length === 0 ? (
              <p className="text-xs text-[#B9AECB]">No active campaign balances yet. Scan a receipt or redeem a code below.</p>
            ) : (
              <div className="space-y-2.5">
                {campaignBalances.map((cb) => (
                  <div key={cb.campaign_id} className="border-b border-white/10 pb-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">{cb.campaign_title}</div>
                      <div className="text-white/55">{cb.brand_name}</div>
                    </div>
                    <div className="text-right font-mono-num shrink-0">
                      <div className="text-orange-400 font-bold">{cb.juzzup_balance} Juzzup</div>
                      <div className="text-emerald-400 font-bold">
                        {cb.gbuzz_balance} GBuzz ({formatKwacha(cb.gbuzz_balance, gbuzzPerKwacha)})
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={handleRedeemCode} className={`${cardSurface} rounded-3xl p-5 space-y-3`}>
            <div className="flex items-center gap-2 font-display text-base font-bold text-white">
              <Ticket className="h-4 w-4 text-orange-400" />
              <span>Redeem receipt code</span>
            </div>
            <p className="text-xs text-[#B9AECB]">
              Enter printed pack or store codes (try <span className="font-mono-num text-white/85">BOOM-2026-ZM1</span> or <span className="font-mono-num text-white/85">ZAMMILK-990</span>).
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={receiptCode}
                onChange={(e) => setReceiptCode(e.target.value)}
                placeholder="e.g. BOOM-2026-ZM1"
                className="flex-1 min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs font-mono-num uppercase text-white"
              />
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] px-4 rounded-xl bg-orange-500 text-slate-950 font-bold text-xs whitespace-nowrap"
              >
                Redeem
              </button>
            </div>
            {codeMessage && <div className="text-xs text-emerald-300 font-medium">{codeMessage}</div>}
          </form>
        </div>

        {/* Mobile Money Cash-out */}
        <div className="lg:col-span-7 space-y-4">
          <form onSubmit={handleCashout} className={`${cardSurface} rounded-3xl p-5 space-y-4`}>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Send className="h-4 w-4 text-emerald-400" />
                Cash out Main GBuzz to Mobile Money
              </h2>
              <span className="font-mono-num text-xs text-white/70">
                Min {minCashout} GBuzz ({formatKwacha(minCashout, gbuzzPerKwacha)})
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setProvider('MTN')}
                className={`min-h-[44px] rounded-xl border text-xs font-bold ${
                  provider === 'MTN'
                    ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                    : 'border-white/15 bg-white/5 text-white/70'
                }`}
              >
                MTN MoMo
              </button>
              <button
                type="button"
                onClick={() => setProvider('AIRTEL')}
                className={`min-h-[44px] rounded-xl border text-xs font-bold ${
                  provider === 'AIRTEL'
                    ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                    : 'border-white/15 bg-white/5 text-white/70'
                }`}
              >
                Airtel Money
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-white/70 mb-1">Zambian +260 phone</label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => handlePhoneChange(e.target.value)}
                  placeholder="+260971234567"
                  className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 text-sm font-mono-num text-white"
                />
                <div
                  className={`mt-1 text-[11px] flex items-center gap-1 ${
                    carrierInfo.carrier === 'MTN'
                      ? 'text-amber-300'
                      : carrierInfo.carrier === 'AIRTEL'
                      ? 'text-rose-300'
                      : carrierInfo.carrier === 'ZAMTEL'
                      ? 'text-orange-300'
                      : 'text-white/55'
                  }`}
                >
                  <Smartphone className="h-3 w-3 shrink-0" />
                  <span>{carrierInfo.label}</span>
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs text-white/70">
                    Main GBuzz (avail: {user.main_gbuzz_balance})
                  </label>
                  <div className="flex items-center gap-1">
                    {[
                      { label: 'Min', val: minCashout },
                      { label: '50%', val: Math.max(minCashout, Math.floor(user.main_gbuzz_balance / 2)) },
                      { label: 'Max', val: Math.max(minCashout, user.main_gbuzz_balance) },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setCashoutGbuzz(String(preset.val))}
                        className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-bold text-white/85"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  required
                  min={minCashout}
                  value={cashoutGbuzz}
                  onChange={(e) => setCashoutGbuzz(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3 text-sm font-mono-num text-white"
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-xs pt-1">
              <span className="text-[#B9AECB]">
                Payout estimate: <span className="font-mono-num text-emerald-400 font-bold">{formatKwacha(Number(cashoutGbuzz || 0), gbuzzPerKwacha)}</span>
              </span>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[46px] px-5 rounded-xl bg-emerald-500 text-slate-950 font-bold text-sm hover:bg-emerald-400"
              >
                {user.phone_verified === 1 ? 'Request payout' : 'Verify +260 to cash out'}
              </button>
            </div>
            {cashoutMsg && <div className="text-xs text-emerald-300 font-medium">{cashoutMsg}</div>}
          </form>

          {/* Cashout Tracking & Ledger */}
          <div className={`${cardSurface} rounded-3xl p-5 space-y-4`}>
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <History className="h-4 w-4 text-white/70" />
              Cash-out status & ledger
            </h3>

            {(data.userData?.myCashouts || []).length > 0 && (
              <div className="space-y-2 pb-3 border-b border-white/10">
                <div className="text-xs font-semibold text-white/75">Recent cash-out requests</div>
                {data.userData!.myCashouts.map((c) => (
                  <div key={c.id} className="flex items-center justify-between text-xs bg-white/5 rounded-xl px-3 py-2">
                    <div>
                      <span className="font-bold text-white">{c.provider}</span> · <span className="font-mono-num text-white/75">{c.phone}</span>
                      {c.payout_ref && <div className="text-[11px] font-mono-num text-emerald-300">Ref: {c.payout_ref}</div>}
                    </div>
                    <div className="text-right">
                      <div className="font-mono-num font-bold text-emerald-400">K{c.kwacha_amount.toFixed(2)}</div>
                      <div className="text-[11px] flex items-center justify-end gap-1 capitalize text-white/80">
                        {c.status === 'paid' && <CheckCircle2 className="h-3 w-3 text-emerald-400" />}
                        {c.status === 'pending' && <Clock className="h-3 w-3 text-amber-300" />}
                        {c.status === 'rejected' && <XCircle className="h-3 w-3 text-rose-400" />}
                        <span>{c.status}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {(data.userData?.ledger || []).map((l) => (
                <div key={l.id} className="flex items-center justify-between gap-2 border-b border-white/10 pb-2 text-xs">
                  <div className="min-w-0">
                    <div className="text-white/90 truncate">{l.note}</div>
                    <div className="text-[11px] text-white/50">
                      {l.campaign_title || 'Main Wallet'} · {l.created_at.slice(0, 16)}
                    </div>
                  </div>
                  <div
                    className={`font-mono-num font-bold shrink-0 ${
                      l.delta >= 0
                        ? l.currency === 'JUZZUP'
                          ? 'text-orange-400'
                          : 'text-emerald-400'
                        : 'text-white/70'
                    }`}
                  >
                    {l.delta >= 0 ? `+${l.delta}` : l.delta} {l.currency}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
