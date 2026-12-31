import React, { useEffect, useState } from 'react';
import { ArrowLeft, Loader2, ShieldCheck, X } from 'lucide-react';
import googleIcon from '../assets/connectors/google.svg';
import kimaMascot from '../assets/kima-mascot.png';
import type { UserProfile } from '../types/app';

interface SignInScreenProps {
  googleConfigured: boolean;
  onSignedIn: (user: UserProfile) => void;
  onBackToLaunch?: () => void;
}

export const SignInScreen: React.FC<SignInScreenProps> = ({
  googleConfigured,
  onSignedIn,
  onBackToLaunch,
}) => {
  const [isMaximized, setIsMaximized] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  useEffect(() => {
    const api = window.kimaAPI?.windowControls;
    if (!api) return;
    void api.isMaximized().then(setIsMaximized);
    return api.onMaximizedChange(setIsMaximized);
  }, []);

  const handleGoogleSignIn = async () => {
    if (isSigningIn) return;
    setErrorMsg(null);
    setIsSigningIn(true);
    try {
      const res = await window.kimaAPI?.auth.signInWithGoogle();
      if (res?.ok && res.user) {
        onSignedIn(res.user);
        return;
      }
      if (res?.cancelled) {
        setErrorMsg(null);
        return;
      }
      setErrorMsg(
        res?.message || 'Google Sign-In could not be completed. Please try again.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setIsSigningIn(false);
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#191918] text-[#F5F5F4] select-none overflow-hidden">
      {/* Clean Frameless Bar */}
      <header className="h-[40px] w-full flex items-center justify-between px-3 app-drag shrink-0">
        <div>
          {onBackToLaunch && (
            <button
              type="button"
              onClick={onBackToLaunch}
              aria-label="Back"
              className="app-no-drag w-7 h-7 rounded-lg flex items-center justify-center text-[#9B9B96] hover:text-[#F5F5F4] hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
        </div>
        <div className="flex items-center">
          <button
            type="button"
            onClick={() => window.kimaAPI?.windowControls.minimize()}
            aria-label="Minimize"
            className="app-no-drag w-11 h-[36px] flex items-center justify-center text-[#F5F5F4] hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            <svg width="10" height="1" viewBox="0 0 10 1" fill="none">
              <rect width="10" height="1" fill="currentColor" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => window.kimaAPI?.windowControls.toggleMaximize()}
            aria-label={isMaximized ? 'Restore' : 'Maximize'}
            className="app-no-drag w-11 h-[36px] flex items-center justify-center text-[#F5F5F4] hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <rect x="0.75" y="0.75" width="8.5" height="8.5" stroke="currentColor" strokeWidth="1" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => window.kimaAPI?.windowControls.close()}
            aria-label="Close"
            className="app-no-drag w-11 h-[36px] flex items-center justify-center text-[#F5F5F4] hover:bg-[#c42b1c] hover:text-white transition-colors cursor-pointer"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <path d="M1 1L9 9M9 1L1 9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </header>

      {/* Sign In Card (Strictly Google OAuth + Privacy Notice) */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 pb-10">
        <div className="flex items-center gap-2.5 mb-5">
          <img
            src={kimaMascot}
            alt="KIMA"
            draggable={false}
            className="w-8 h-8 object-contain"
          />
          <h1 className="font-kima-serif text-[32px] font-medium tracking-[-0.015em] text-[#F5F5F4]">
            Sign In
          </h1>
        </div>

        <div
          data-google-configured={googleConfigured ? 'true' : 'false'}
          className="w-[400px] max-w-full rounded-[20px] bg-[#222220] border border-white/[0.09] shadow-[0_22px_55px_rgba(0,0,0,0.45)] p-7 flex flex-col items-center"
        >
          <button
            type="button"
            onClick={() => void handleGoogleSignIn()}
            disabled={isSigningIn}
            className="w-full h-11 rounded-xl bg-[#32322F] hover:bg-[#3C3C38] border border-white/[0.12] text-[#F5F5F4] text-[14px] font-medium flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60 cursor-pointer"
          >
            {isSigningIn ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#F5F5F4]" />
            ) : (
              <img
                src={googleIcon}
                alt="Google"
                draggable={false}
                className="w-4 h-4 object-contain"
              />
            )}
            <span>
              {isSigningIn
                ? 'Complete sign-in in browser...'
                : 'Continue with Google'}
            </span>
          </button>

          {errorMsg && (
            <div className="mt-3.5 w-full rounded-xl bg-[#191918] border border-amber-400/25 px-3.5 py-2.5 text-[12px] leading-relaxed text-amber-200/90">
              {errorMsg}
            </div>
          )}

          <p className="mt-5 text-[12px] text-[#8E8E87] text-center leading-relaxed">
            By continuing, you acknowledge KIMA&apos;s{' '}
            <button
              type="button"
              onClick={() => setShowPrivacyModal(true)}
              className="text-[#F5F5F4] underline hover:text-white cursor-pointer"
            >
              Privacy Policy
            </button>
            .
          </p>
        </div>
      </div>

      {/* Concise Local Privacy Modal */}
      {showPrivacyModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-[440px] max-w-full rounded-2xl bg-[#222220] border border-white/[0.10] shadow-[0_24px_60px_rgba(0,0,0,0.65)] p-5 text-[#E6E6E1]">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#A8A29E]" />
                <h2 className="text-[15px] font-semibold text-[#F5F5F4]">
                  KIMA Desktop Privacy Summary
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowPrivacyModal(false)}
                aria-label="Close privacy notice"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9B9B96] hover:text-white hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-[12.5px] leading-relaxed text-[#B5B5AE]">
              <p>
                KIMA signs you in directly with Google using system-browser verification and a temporary local listener on your PC with no intermediary auth server.
              </p>
              <p>
                Tokens and connector credentials are encrypted locally using Windows Data Protection via Electron <code className="font-mono text-[#F5F5F4]">safeStorage</code>.
              </p>
              <p>
                Your chats, project instructions, and long-term memory stay stored locally on your Windows device.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
