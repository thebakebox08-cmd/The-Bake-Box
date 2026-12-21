import { useEffect, useState } from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { isAuthorizedAdminUser } from '../../bakeBoxLogic';
import { supabase } from '../../supabase';
import { BrandLogo } from '../Brand';

interface AdminLoginProps {
  bakeryName: string;
  onBackToStore: () => void;
}

export function AdminLogin({ bakeryName, onBackToStore }: AdminLoginProps) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void supabase.auth.getUser().then(async ({ data, error: userError }) => {
      const user = !userError ? data.user : null;
      if (!user) return;
      if (!isAuthorizedAdminUser(user)) {
        await supabase.auth.signOut({ scope: 'global' });
        if (!cancelled) setError('Access denied — admin account required');
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleGoogleLogin = async () => {
    setError('');
    setBusy(true);
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/admin`,
          queryParams: { prompt: 'select_account' },
        },
      });
      if (oauthError) {
        setError(oauthError.message || 'Could not start Google sign-in.');
        setBusy(false);
      }
    } catch {
      setError('Could not reach Google sign-in. Try again.');
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#EFE8DE] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#F9F6F1] border border-[#E2D7C8] p-8 shadow-lg space-y-6">
        <div className="text-center space-y-3">
          <div className="flex justify-center">
            <BrandLogo className="h-14 w-auto" />
          </div>
          <div>
            <h1 className="font-heading text-xl font-extrabold text-[#3D1F16]">Baker Admin Portal</h1>
            <p className="text-xs text-[#6B5E55]">
              Sign in with the authorised Google account to manage products, pricing, orders and
              WhatsApp settings
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={busy}
          className="flex w-full min-h-11 items-center justify-center gap-2.5 bg-[#120D0B] px-4 py-2.5 text-xs font-bold uppercase tracking-[0.12em] text-[#F9F6F1] transition-colors hover:bg-[#3D1F16] disabled:opacity-60"
        >
          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
          <span>{busy ? 'Opening Google Sign-In…' : 'Continue with Google'}</span>
        </button>

        {error && (
          <p
            role="alert"
            className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5"
          >
            {error}
          </p>
        )}

        <p className="bg-[#EFE8DE] rounded-xl p-3 text-center text-[11px] leading-relaxed text-[#6B5E55]">
          Admin access is limited to the bakery owner&apos;s Google account with the{' '}
          <strong>admin</strong> role in Supabase. Password sign-in is disabled.
        </p>

        <button
          type="button"
          onClick={onBackToStore}
          className="w-full inline-flex items-center justify-center gap-1.5 text-center text-xs font-semibold text-[#6E4A3A] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Return to {bakeryName} Storefront</span>
        </button>
      </div>
    </div>
  );
}
