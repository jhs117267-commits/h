import React, { useEffect, useState } from 'react';
import kimaMascot from '../assets/kima-mascot.png';

interface WelcomeLaunchProps {
  onGetStarted: () => void;
}

export const WelcomeLaunch: React.FC<WelcomeLaunchProps> = ({
  onGetStarted,
}) => {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    const api = window.kimaAPI?.windowControls;
    if (!api) return;
    void api.isMaximized().then(setIsMaximized);
    return api.onMaximizedChange(setIsMaximized);
  }, []);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#191918] text-[#F5F5F4] select-none overflow-hidden">
      {/* Minimal Windows Title Controls */}
      <header className="h-[40px] w-full flex items-center justify-end px-1 app-drag shrink-0">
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

      {/* Centered KIMA Launch Stage */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 pb-10">
        <div className="flex flex-col items-center text-center max-w-[420px]">
          <div className="w-[68px] h-[68px] rounded-[18px] bg-[#242422] border border-white/[0.10] shadow-[0_14px_34px_rgba(0,0,0,0.45)] flex items-center justify-center mb-6">
            <img
              src={kimaMascot}
              alt="KIMA"
              draggable={false}
              className="w-11 h-11 object-contain select-none"
            />
          </div>

          <h1 className="font-kima-serif text-[34px] leading-tight tracking-[-0.02em] text-[#F5F5F4] mb-2.5">
            KIMA <span className="italic font-normal">for</span> Windows
          </h1>

          <p className="text-[14.5px] text-[#9B9B96] mb-10">
            The fastest way to work with KIMA
          </p>

          <button
            type="button"
            onClick={onGetStarted}
            className="w-[340px] max-w-full h-11 rounded-xl bg-[#F5F5F4] hover:bg-white text-[#191918] text-[14.5px] font-medium shadow-[0_6px_22px_rgba(0,0,0,0.3)] active:scale-[0.99] transition-all cursor-pointer"
          >
            Get started
          </button>
        </div>
      </div>
    </div>
  );
};
