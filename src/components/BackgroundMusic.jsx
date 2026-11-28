import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

const BACKGROUND_AUDIO_SRC = `${import.meta.env.BASE_URL}background.mp3`;

const BackgroundMusic = ({ theme, onHoverChange }) => {
  const audioRef = useRef(null);
  const buttonRef = useRef(null);
  const userPausedRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [needsInteraction, setNeedsInteraction] = useState(false);

  const startPlayback = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || userPausedRef.current) return;

    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise.then(
        () => {
          setIsPlaying(true);
          setNeedsInteraction(false);
        },
        () => {
          setIsPlaying(false);
          setNeedsInteraction(true);
        }
      );
    }
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    audio.volume = 0.5;
    audio.loop = true;

    const handlePlay = () => {
      setIsPlaying(true);
      setNeedsInteraction(false);
    };

    const handlePause = () => {
      setIsPlaying(false);
    };

    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);

    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise.then(
        () => {
          setIsPlaying(true);
          setNeedsInteraction(false);
        },
        () => {
          setIsPlaying(false);
          setNeedsInteraction(true);
        }
      );
    }

    return () => {
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.pause();
    };
  }, []);

  useEffect(() => {
    if (!needsInteraction || userPausedRef.current) return;

    const unlockAudio = (event) => {
      if (buttonRef.current && buttonRef.current.contains(event.target)) {
        return;
      }
      startPlayback();
    };

    const events = ['pointerdown', 'keydown', 'touchstart', 'click'];
    events.forEach((evt) => {
      window.addEventListener(evt, unlockAudio, { capture: true, passive: true });
    });

    return () => {
      events.forEach((evt) => {
        window.removeEventListener(evt, unlockAudio, { capture: true });
      });
    };
  }, [needsInteraction, startPlayback]);

  const toggleAudio = () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!audio.paused) {
      userPausedRef.current = true;
      audio.pause();
      setIsPlaying(false);
      setNeedsInteraction(false);
    } else {
      userPausedRef.current = false;
      startPlayback();
    }
  };

  const primaryColor = theme?.primary || '#3b82f6';
  const accentColor = theme?.accent || '#60a5fa';

  return (
    <>
      <audio
        ref={audioRef}
        src={BACKGROUND_AUDIO_SRC}
        loop
        preload="auto"
        playsInline
      />

      <button
        ref={buttonRef}
        type="button"
        onClick={toggleAudio}
        onMouseEnter={() => onHoverChange?.(true)}
        onMouseLeave={() => onHoverChange?.(false)}
        aria-label={isPlaying ? 'Mute background music' : 'Play background music'}
        title={isPlaying ? 'Pause background music' : 'Play background music'}
        className="fixed bottom-5 right-5 z-[110] flex items-center gap-2.5 px-4 py-2.5 rounded-full bg-slate-950/85 backdrop-blur-xl border text-xs font-mono font-bold uppercase tracking-widest text-white transition-all duration-300 hover:scale-105 active:scale-95 cursor-pointer select-none"
        style={{
          borderColor: isPlaying ? `${primaryColor}80` : 'rgba(255,255,255,0.15)',
          boxShadow: isPlaying
            ? `0 0 24px ${primaryColor}45`
            : '0 8px 30px rgba(0,0,0,0.6)',
        }}
      >
        {isPlaying ? (
          <>
            <Volume2 size={16} style={{ color: accentColor }} />
            <span className="hidden sm:inline text-[10px] text-slate-200">BGM ON</span>
            <span className="flex items-end gap-0.5 h-3" aria-hidden="true">
              <span
                className="w-0.5 rounded-full animate-pulse"
                style={{ height: '60%', backgroundColor: accentColor }}
              />
              <span
                className="w-0.5 rounded-full animate-pulse"
                style={{ height: '100%', backgroundColor: primaryColor, animationDelay: '150ms' }}
              />
              <span
                className="w-0.5 rounded-full animate-pulse"
                style={{ height: '75%', backgroundColor: accentColor, animationDelay: '300ms' }}
              />
            </span>
          </>
        ) : (
          <>
            <VolumeX size={16} className="text-slate-400" />
            <span className="text-[10px] text-slate-300">
              {needsInteraction ? 'Tap for Music' : 'BGM OFF'}
            </span>
          </>
        )}
      </button>
    </>
  );
};

export default BackgroundMusic;
