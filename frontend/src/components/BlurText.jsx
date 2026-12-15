import React, { useEffect, useRef } from 'react';

const HERO_WORDS = [
  { text: 'Recrie', duration: 1.25, delay: 0.06, blur: 18, scale: 0.9 },
  { text: 'seu', duration: 1.3, delay: 0.17, blur: 15, scale: 0.92 },
  { text: 'servidor', duration: 1.4, delay: 0.29, blur: 17, scale: 0.91, breakBefore: true },
  { text: 'Discord.', duration: 1.5, delay: 0.43, blur: 19, scale: 0.9, className: 'zender-hero-highlight' },
];

function ProximityText({ text }) {
  return (
    <>
      <span className="sr-only select-none">{text}</span>
      <span aria-hidden="true">
        {Array.from(text).map((letter, index) => (
          <span data-proximity-letter="" key={index}>{letter}</span>
        ))}
      </span>
    </>
  );
}

function BlurReveal({ words = HERO_WORDS }) {
  return (
    <span>
      {words.map((word, index) => (
        <React.Fragment key={index}>
          {word.breakBefore ? <br /> : index > 0 ? ' ' : null}
          <span
            className={`blur-text-word ${word.className || ''}`}
            style={{
              '--blur-text-duration': `${word.duration}s`,
              '--blur-text-delay': `${word.delay}s`,
              '--blur-text-radius': `${word.blur}px`,
              '--blur-text-scale': word.scale ?? 1,
            }}
          >
            <ProximityText text={word.text} />
          </span>
        </React.Fragment>
      ))}
    </span>
  );
}

export function HeroTitle() {
  const containerRef = useRef(null);
  const textRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    const root = textRef.current;
    if (!container || !root) return undefined;
    const letters = Array.from(root.querySelectorAll('[data-proximity-letter]'));
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let mouseX = 0;
    let mouseY = 0;
    let frame = 0;
    const radius = 92;

    const reset = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      for (const letter of letters) letter.style.removeProperty('--proximity-level');
    };

    const update = () => {
      frame = 0;
      const levels = letters.map((letter) => {
        const rect = letter.getBoundingClientRect();
        const distance = Math.hypot(
          mouseX - rect.left - rect.width / 2,
          mouseY - rect.top - rect.height / 2,
        );
        return Math.max(0, 1 - distance / Math.max(1, radius)) ** 1.5;
      });
      letters.forEach((letter, index) => {
        if (levels[index] < 0.005) letter.style.removeProperty('--proximity-level');
        else letter.style.setProperty('--proximity-level', levels[index].toFixed(3));
      });
    };

    const onPointerMove = (event) => {
      if (event.pointerType !== 'mouse' || reducedMotion.matches) return;
      if (document.documentElement.dataset.reducedMotion === 'true') return;
      mouseX = event.clientX;
      mouseY = event.clientY;
      if (!frame) frame = requestAnimationFrame(update);
    };

    container.addEventListener('pointermove', onPointerMove, { passive: true });
    container.addEventListener('pointerleave', reset);
    container.addEventListener('pointercancel', reset);
    reducedMotion.addEventListener('change', reset);

    return () => {
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', reset);
      container.removeEventListener('pointercancel', reset);
      reducedMotion.removeEventListener('change', reset);
      reset();
    };
  }, []);

  return (
    <h1 id="zender-hero-title" ref={containerRef}>
      <span ref={textRef} style={{ '--proximity-base': 650 }}>
        <BlurReveal />
      </span>
    </h1>
  );
}
