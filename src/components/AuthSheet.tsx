import React, { useEffect, useState } from 'react';
import { ShieldCheck, Smartphone, X, Lock, Building2 } from 'lucide-react';
import { UserProfile } from '../types';
import { detectZambianCarrier } from '../utils/zambiaPhone';

interface AuthSheetProps {
  open: boolean;
  initialMode?: 'login' | 'register' | 'verify_phone' | 'admin';
  user: UserProfile | null;
  token: string | null;
  onClose: () => void;
  onAuthenticated: (token: string, user: UserProfile) => void;
  onUserUpdated: (user: UserProfile) => void;
}

export const AuthSheet: React.FC<AuthSheetProps> = ({
  open,
  initialMode = 'login',
  user,
  token,
  onClose,
  onAuthenticated,
  onUserUpdated,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'verify_phone' | 'admin'>(initialMode);
  const [role, setRole] = useState<'shopper' | 'brand' | 'admin'>('shopper');
  const [displayName, setDisplayName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [phone, setPhone] = useState(user?.phone || '+260');
  const [companyName, setCompanyName] = useState('');
  const [companySector, setCompanySector] = useState('FMCG & Retail');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [otpHint, setOtpHint] = useState<string | null>(null);
  const [otpSent, setOtpSent] = useState(false);
  const [adminStatus, setAdminStatus] = useState<{ hasAdminAccount: boolean; envPasscodeConfigured: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isDesignatedAdmin =
    identifier.trim().toLowerCase() === 'hainsmart2222@gmail.com' ||
    identifier.trim().toLowerCase() === 'admin@zoin.zm';

  useEffect(() => {
    setMode(initialMode);
    setError(null);
    if (user?.phone) setPhone(user.phone);
  }, [initialMode, open, user?.phone]);

  useEffect(() => {
    if (open && mode === 'admin') {
      fetch('/api/auth/admin-status')
        .then((r) => r.json())
        .then((d) => setAdminStatus(d))
        .catch(() => {});
    }
  }, [open, mode]);

  if (!open) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Login failed');
      onAuthenticated(data.token, data.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const isEmail = identifier.includes('@');
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName,
          email: isEmail ? identifier.trim() : undefined,
          phone: isEmail ? undefined : identifier.trim(),
          password,
          role,
          companyName: role === 'brand' ? companyName : undefined,
          companySector: role === 'brand' ? companySector : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Registration failed');
      onAuthenticated(data.token, data.user);
      if (data.user?.role === 'admin' || role === 'brand') {
        onClose();
      } else {
        setMode('verify_phone');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDemo = async (demoRole: 'shopper' | 'brand') => {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/auth/demo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: demoRole }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Demo sign-in failed');
      onAuthenticated(data.token, data.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const needsClaim = adminStatus && !adminStatus.hasAdminAccount && !adminStatus.envPasscodeConfigured;
      const endpoint = needsClaim ? '/api/auth/admin-claim' : '/api/auth/admin-login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: displayName || 'Zoin Admin', password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Admin access failed');
      onAuthenticated(data.token, data.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin access failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSendOtp = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/phone/send-otp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ phone }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send SMS code');
      setOtpSent(true);
      setOtpHint(data.message || null);
      if (data.sandboxOtp) setOtp(data.sandboxOtp);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send SMS');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/phone/verify-otp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ phone, otp }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Verification failed');
      onUserUpdated(data.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'verify_phone' ? 'Verify +260 phone' : mode === 'admin' ? 'Admin access' : mode === 'register' ? 'Join zoin' : 'Sign in to zoin'}
      className="fixed inset-0 z-[75] bg-[#0B0A12]/97 backdrop-blur-2xl flex flex-col justify-between overflow-y-auto text-white"
    >
      <div className="w-full max-w-3xl mx-auto px-5 pt-5 pb-3 flex items-center justify-between gap-3 border-b border-white/10 shrink-0">
        <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white">
          {mode === 'verify_phone'
            ? 'Verify +260 phone'
            : mode === 'admin'
            ? 'Admin access'
            : mode === 'register'
            ? 'Join zoin'
            : 'Sign in to zoin'}
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] min-w-[44px] px-3 flex items-center justify-center gap-1.5 rounded-2xl bg-white/10 text-xs font-bold text-white/85 hover:bg-white/20 hover:text-white ios-press"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
          <span>Close</span>
        </button>
      </div>
      <div className="flex-1 w-full max-w-md mx-auto px-5 py-6 flex flex-col justify-center">
        <div className="w-full rounded-[28px] bg-[#16161E]/95 border border-white/15 p-5 sm:p-6 shadow-2xl">

        {mode !== 'verify_phone' && (
          <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl ios-segmented mb-5">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(null); }}
              className={`min-h-[40px] rounded-xl text-xs font-semibold ios-press ${mode === 'login' ? 'bg-[#2A2A35] text-white shadow-sm' : 'text-white/60 hover:text-white'}`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(null); }}
              className={`min-h-[40px] rounded-xl text-xs font-semibold ios-press ${mode === 'register' ? 'bg-[#2A2A35] text-white shadow-sm' : 'text-white/60 hover:text-white'}`}
            >
              Create account
            </button>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-xl border border-rose-400/30 bg-rose-500/15 px-3.5 py-2.5 text-sm text-rose-200">
            {error}
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-white/70 mb-1.5">Phone (+260...) or Email</label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="+260971234567 or you@example.zm"
                className="w-full min-h-[46px] rounded-xl bg-white/5 border border-white/15 px-3.5 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-white/70 mb-1.5">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full min-h-[46px] rounded-xl bg-white/5 border border-white/15 px-3.5 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-amber-400"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-orange-500 to-emerald-500 font-semibold text-sm text-slate-950 hover:opacity-95 disabled:opacity-50"
            >
              {busy ? 'Signing in...' : 'Sign in'}
            </button>

            <div className="pt-3 border-t border-white/10 space-y-2">
              <p className="text-xs text-white/60">Quick workspace preview accounts</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleDemo('shopper')}
                  disabled={busy}
                  className="min-h-[44px] rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-white hover:bg-white/10"
                >
                  Demo Shopper (Chanda)
                </button>
                <button
                  type="button"
                  onClick={() => handleDemo('brand')}
                  disabled={busy}
                  className="min-h-[44px] rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-white hover:bg-white/10"
                >
                  Demo Brand (Trade Kings)
                </button>
              </div>
            </div>
          </form>
        )}

        {mode === 'register' && (
          <form onSubmit={handleRegister} className="space-y-3.5">
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setRole('shopper')}
                className={`min-h-[44px] rounded-xl border px-2 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  role === 'shopper'
                    ? 'border-orange-400 bg-orange-500/15 text-orange-200 shadow-sm'
                    : 'border-white/15 bg-white/5 text-white/70 hover:text-white'
                }`}
              >
                <Smartphone className="h-4 w-4" /> Shopper
              </button>
              <button
                type="button"
                onClick={() => setRole('brand')}
                className={`min-h-[44px] rounded-xl border px-2 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  role === 'brand'
                    ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200 shadow-sm'
                    : 'border-white/15 bg-white/5 text-white/70 hover:text-white'
                }`}
              >
                <Building2 className="h-4 w-4" /> Brand
              </button>
              <button
                type="button"
                onClick={() => {
                  setRole('admin');
                  if (!identifier || identifier.startsWith('+260')) {
                    setIdentifier('hainsmart2222@gmail.com');
                  }
                }}
                className={`min-h-[44px] rounded-xl border px-2 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  role === 'admin'
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200 shadow-sm'
                    : 'border-white/15 bg-white/5 text-white/70 hover:text-white'
                }`}
              >
                <ShieldCheck className="h-4 w-4 text-amber-400" /> Admin
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-white/70 mb-1">Display name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={role === 'admin' ? 'Admin (e.g. Smart / Hainsmart)' : 'e.g. Mwila Phiri'}
                className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3.5 text-sm text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            {role === 'brand' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-white/70 mb-1">Company name</label>
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="e.g. Zambia Sugar"
                    className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3.5 text-sm text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-white/70 mb-1">Sector</label>
                  <input
                    type="text"
                    value={companySector}
                    onChange={(e) => setCompanySector(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3.5 text-sm text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-white/70 mb-1">
                {role === 'shopper'
                  ? 'Phone (+260...) or Email'
                  : role === 'admin'
                  ? 'Designated Admin Email'
                  : 'Work Email'}
              </label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={
                  role === 'shopper'
                    ? '+260971234567 or you@example.com'
                    : role === 'admin'
                    ? 'hainsmart2222@gmail.com'
                    : 'marketing@company.zm'
                }
                className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3.5 text-sm text-white focus:outline-none focus:border-amber-400"
              />
              {isDesignatedAdmin && (
                <div className="mt-1.5 flex items-center gap-2 text-xs text-amber-300 font-semibold bg-amber-400/15 border border-amber-400/35 rounded-xl px-3 py-1.5">
                  <ShieldCheck className="h-4 w-4 text-amber-400 shrink-0" />
                  <span>Designated Admin recognized — Full administrator privileges will be granted with your password.</span>
                </div>
              )}
              {role === 'admin' && !isDesignatedAdmin && (
                <div className="mt-1.5 text-[11px] text-amber-200/90 bg-amber-500/10 border border-amber-500/20 rounded-xl px-3 py-2">
                  Use your designated admin email <strong className="text-amber-300">hainsmart2222@gmail.com</strong> to create your admin account with your own password.
                </div>
              )}
              {role === 'shopper' && !identifier.includes('@') && identifier.trim().length > 3 && (
                <div className="mt-1 text-[11px] text-white/65">
                  {detectZambianCarrier(identifier).label}
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-white/70 mb-1">
                {role === 'admin' ? 'Create Your Admin Password (min 6 chars)' : 'Password (min 6 chars)'}
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your personal password"
                className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3.5 text-sm text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className={`w-full min-h-[48px] rounded-xl font-semibold text-sm transition-all ${
                isDesignatedAdmin || role === 'admin'
                  ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-lg'
                  : 'bg-gradient-to-r from-orange-500 to-emerald-500 text-slate-950'
              }`}
            >
              {busy
                ? 'Creating account...'
                : isDesignatedAdmin || role === 'admin'
                ? 'Create & Activate Admin Account'
                : role === 'brand'
                ? 'Create Brand Account'
                : 'Create Shopper Account'}
            </button>
          </form>
        )}

        {mode === 'admin' && (
          <form onSubmit={handleAdminSubmit} className="space-y-4">
            <div className="rounded-xl border border-white/10 bg-white/5 p-3.5 text-xs text-white/80 flex items-start gap-2.5">
              <Lock className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
              <span>
                {adminStatus && !adminStatus.hasAdminAccount && !adminStatus.envPasscodeConfigured
                  ? 'First-run setup: choose an Admin passcode to claim and lock the zoin Admin console.'
                  : 'Enter your zoin Admin passcode to manage campaigns, receipt queues, payouts, and AI ops.'}
              </span>
            </div>
            {adminStatus && !adminStatus.hasAdminAccount && !adminStatus.envPasscodeConfigured && (
              <div>
                <label className="block text-xs font-medium text-white/70 mb-1">Admin display name</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Zoin Operations"
                  className="w-full min-h-[44px] rounded-xl bg-white/5 border border-white/15 px-3.5 text-sm text-white"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-white/70 mb-1">Admin passcode</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter passcode"
                className="w-full min-h-[46px] rounded-xl bg-white/5 border border-white/15 px-3.5 text-sm text-white"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] rounded-xl bg-amber-400 font-semibold text-sm text-slate-950 hover:bg-amber-300"
            >
              {busy
                ? 'Verifying...'
                : adminStatus && !adminStatus.hasAdminAccount && !adminStatus.envPasscodeConfigured
                ? 'Claim Admin Access'
                : 'Sign in as Admin'}
            </button>
          </form>
        )}

        {mode === 'verify_phone' && (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-3.5 text-xs text-emerald-100 flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>One account per +260 phone. SMS verification unlocks GBuzz earning, marketplace bids, and mobile money cash-outs.</span>
            </div>
            <div>
              <label className="block text-xs font-medium text-white/70 mb-1">Zambian MTN / Airtel / Zamtel Number</label>
              <div className="flex gap-2">
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+260971234567"
                  className="flex-1 min-h-[46px] rounded-xl bg-white/5 border border-white/15 px-3.5 text-sm font-mono-num text-white"
                />
                <button
                  type="button"
                  onClick={handleSendOtp}
                  disabled={busy}
                  className="min-h-[46px] px-4 rounded-xl bg-white/15 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap shrink-0"
                >
                  {otpSent ? 'Resend SMS' : 'Send code'}
                </button>
              </div>
              <div className="mt-1 text-[11px] text-white/65">
                {detectZambianCarrier(phone).label}
              </div>
            </div>
            {otpHint && (
              <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                {otpHint}
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-white/70 mb-1">6-digit SMS code</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="123456"
                className="w-full min-h-[46px] rounded-xl bg-white/5 border border-white/15 px-3.5 text-base font-mono-num tracking-widest text-white"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] rounded-xl bg-emerald-500 font-semibold text-sm text-slate-950 hover:bg-emerald-400"
            >
              {busy ? 'Confirming...' : 'Verify phone number'}
            </button>
          </form>
        )}
        </div>
      </div>
      <div className="w-full max-w-3xl mx-auto px-5 pb-6 shrink-0" />
    </div>
  );
};
