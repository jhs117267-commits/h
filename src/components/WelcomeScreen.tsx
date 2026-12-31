import React, { useEffect, useMemo, useRef } from 'react';
import kimaMascot from '../assets/kima-mascot.png';

interface WelcomeScreenProps {
  isComposerFocused: boolean;
  attentionSignal: number;
  isTemporaryChat: boolean;
  displayName?: string | null;
  greetByName?: boolean;
}

function getTimeBasedGreeting(
  isTemporaryChat: boolean,
  displayName?: string | null,
  greetByName = true
): string {
  if (isTemporaryChat) {
    return 'Ready when you are';
  }
  const hour = new Date().getHours();
  const base =
    hour >= 5 && hour < 12
      ? 'Good morning'
      : hour >= 12 && hour < 17
        ? 'Good afternoon'
        : hour >= 17 && hour < 22
          ? 'Good evening'
          : 'What shall we build?';

  const cleanName = displayName?.trim();
  if (greetByName && cleanName && hour >= 5 && hour < 22) {
    return `${base}, ${cleanName}`;
  }
  return base;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  isComposerFocused,
  attentionSignal,
  isTemporaryChat,
  displayName,
  greetByName = true,
}) => {
  const mascotRef = useRef<HTMLDivElement | null>(null);
  const glowRef = useRef<HTMLDivElement | null>(null);

  const targetTiltRef = useRef({ rx: 0, ry: 0 });
  const currentTiltRef = useRef({ rx: 0, ry: 0 });
  const currentScaleRef = useRef(1);
  const glowCurrentRef = useRef(0);
  const glowPulseRef = useRef(0);
  const isHoveredRef = useRef(false);
  const focusedRef = useRef(isComposerFocused);
  focusedRef.current = isComposerFocused;

  const greeting = useMemo(
    () => getTimeBasedGreeting(isTemporaryChat, displayName, greetByName),
    [isTemporaryChat, displayName, greetByName]
  );

  useEffect(() => {
    if (attentionSignal > 0) {
      glowPulseRef.current = 0.14;
      currentScaleRef.current = 0.975;
    }
  }, [attentionSignal]);

  useEffect(() => {
    if (isComposerFocused) {
      glowPulseRef.current = Math.max(glowPulseRef.current, 0.07);
    }
  }, [isComposerFocused]);

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const animate = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      currentTiltRef.current.rx +=
        (targetTiltRef.current.rx - currentTiltRef.current.rx) * 0.14;
      currentTiltRef.current.ry +=
        (targetTiltRef.current.ry - currentTiltRef.current.ry) * 0.14;

      const scaleGoal = isHoveredRef.current ? 1.03 : 1;
      currentScaleRef.current += (scaleGoal - currentScaleRef.current) * 0.18;

      glowPulseRef.current = Math.max(0, glowPulseRef.current - dt * 0.35);
      const targetGlow =
        (isHoveredRef.current ? 0.15 : 0) +
        (focusedRef.current ? 0.04 : 0) +
        glowPulseRef.current;
      glowCurrentRef.current += (targetGlow - glowCurrentRef.current) * 0.12;

      if (mascotRef.current) {
        const rx = currentTiltRef.current.rx;
        const ry = currentTiltRef.current.ry;
        const sc = currentScaleRef.current;
        mascotRef.current.style.transform =
          `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale3d(${sc.toFixed(4)}, ${sc.toFixed(4)}, 1)`;
      }

      if (glowRef.current) {
        glowRef.current.style.opacity = glowCurrentRef.current.toFixed(3);
      }

      rafId = window.requestAnimationFrame(animate);
    };

    rafId = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const handlePointerEnter = () => {
    isHoveredRef.current = true;
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const normX = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    const normY = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
    targetTiltRef.current.ry = Math.max(-1, Math.min(1, normX)) * 5;
    targetTiltRef.current.rx = -Math.max(-1, Math.min(1, normY)) * 5;
  };

  const handlePointerLeave = () => {
    isHoveredRef.current = false;
    targetTiltRef.current.rx = 0;
    targetTiltRef.current.ry = 0;
  };

  const handlePointerDown = () => {
    currentScaleRef.current = 0.95;
    glowPulseRef.current = 0.18;
  };

  return (
    <div className="flex items-center justify-center gap-3.5 select-none mascot-stage">
      <div
        className="relative flex items-center justify-center cursor-pointer"
        onPointerEnter={handlePointerEnter}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onPointerDown={handlePointerDown}
      >
        <div
          ref={glowRef}
          aria-hidden="true"
          className="absolute w-16 h-16 rounded-full pointer-events-none blur-lg"
          style={{
            opacity: 0,
            background:
              'radial-gradient(circle, rgba(255,255,255,0.45) 0%, rgba(255,255,255,0.08) 55%, rgba(255,255,255,0) 80%)',
          }}
        />
        <div ref={mascotRef} className="mascot-gpu relative z-10">
          <img
            src={kimaMascot}
            alt="KIMA"
            draggable={false}
            className="w-11 h-11 object-contain pointer-events-none select-none"
          />
        </div>
      </div>

      <h1 className="font-kima-serif text-[34px] sm:text-[38px] font-normal tracking-[-0.02em] text-[#ecece9] leading-none">
        {greeting}
      </h1>
    </div>
  );
};
