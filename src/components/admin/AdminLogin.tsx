import { useEffect, useState } from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { isAuthorizedAdminUser } from '../../bakeBoxLogic';
import { supabase } from '../../supabase';
import { BrandLogo } from '../Brand';

interface AdminLoginProps {
  bakeryName: string;
  onBackToStore: () => void;
  onSignedIn: () => void;
}

export function AdminLogin({ bakeryName, onBackToStore, onSignedIn }: AdminLoginProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void supabase.auth.getSession().then(async ({ data }) => {
      const user = data.session?.user ?? null;
      if (user && !isAuthorizedAdminUser(user)) {
        await supabase.auth.signOut();
        setError('Access denied — admin account required');
      }
    });
  }, []);

  const handleGoogleLogin = async () => {
    setError('');
    setBusy(true);
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/admin` },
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

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);

    try {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (authError) {
        setError(authError.message || 'Could not sign in. Check your email and password.');
        return;
      }
      onSignedIn();
    } catch {
      setError('Could not reach the sign-in service. Try again.');
    } finally {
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
              Sign in to manage products, pricing, orders and WhatsApp settings
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={busy}
          className="flex w-full min-h-11 items-center justify-center gap-2.5 bg-[#120D0B] px-4 py-2.5 text-xs font-bold uppercase tracking-[0.12em] text-[#F9F6F1] transition-colors hover:bg-[#3D1F16] disabled:opacity-60"
        >
          <span>Continue with Google</span>
        </button>

        <div className="flex items-center gap-3 text-[10px] font-mono uppercase tracking-[0.16em] text-[#8C6D58]">
          <span className="h-px flex-1 bg-[#E2D7C8]" />
          <span>or email</span>
          <span className="h-px flex-1 bg-[#E2D7C8]" />
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label
              htmlFor="admin-email"
              className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E] mb-1.5"
            >
              Admin Email
            </label>
            <input
              id="admin-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="username"
              required
              className="w-full px-4 py-2.5 rounded-xl bg-white border border-[#DFD3C3] text-sm focus:outline-none focus:border-[#6E4A3A]"
            />
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="block text-xs font-bold uppercase tracking-wider text-[#5C4A3E] mb-1.5"
            >
              Password
            </label>
            <input
              id="admin-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
              className="w-full px-4 py-2.5 rounded-xl bg-white border border-[#DFD3C3] text-sm focus:outline-none focus:border-[#6E4A3A]"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 rounded-full bg-[#6E4A3A] hover:bg-[#4A251B] disabled:opacity-60 text-[#F9F6F1] text-xs font-bold uppercase tracking-[0.12em] flex items-center justify-center gap-2 transition-colors"
          >
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>{busy ? 'Signing In…' : 'Sign In Securely'}</span>
          </button>
        </form>

        <p className="bg-[#EFE8DE] rounded-xl p-3 text-center text-[11px] leading-relaxed text-[#6B5E55]">
          Admin access is limited to accounts with the <strong>admin</strong> role assigned in
          Supabase. Ask the bakery owner to provision your account.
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
