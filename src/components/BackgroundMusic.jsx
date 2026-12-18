import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Repeat,
  Repeat1,
  ListMusic,
  Volume2,
  VolumeX,
} from 'lucide-react';

const MUSIC_MODULES = import.meta.glob(
  '../../music/**/*.{mp3,MP3,wav,WAV,ogg,OGG,m4a,M4A,aac,AAC,flac,FLAC,webm,WEBM,opus,OPUS}',
  { eager: true, query: '?url', import: 'default' }
);

const formatTrackTitle = (filePath) => {
  const fileName = filePath.split('/').pop() || filePath;
  const withoutExt = fileName.replace(/\.[^/.]+$/, '');
  try {
    return decodeURIComponent(withoutExt).replace(/[_-]+/g, ' ').trim() || 'Untitled Track';
  } catch {
    return withoutExt.replace(/[_-]+/g, ' ').trim() || 'Untitled Track';
  }
};

const MUSIC_TRACKS = Object.entries(MUSIC_MODULES)
  .sort(([pathA], [pathB]) =>
    pathA.localeCompare(pathB, undefined, { numeric: true, sensitivity: 'base' })
  )
  .map(([filePath, url], index) => ({
    id: `${index}-${filePath}`,
    title: formatTrackTitle(filePath),
    src: url,
  }));

const PLAYLIST =
  MUSIC_TRACKS.length > 0
    ? MUSIC_TRACKS
    : [
        {
          id: 'default-background',
          title: 'Background Music',
          src: `${import.meta.env.BASE_URL}background.mp3`,
        },
      ];

const BackgroundMusic = ({ theme, onHoverChange }) => {
  const audioRef = useRef(null);
  const containerRef = useRef(null);
  const userPausedRef = useRef(false);
  const shouldAutoPlayRef = useRef(true);
  const failedTracksRef = useRef(new Set());

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isRepeatOne, setIsRepeatOne] = useState(false);
  const [needsInteraction, setNeedsInteraction] = useState(false);
  const [isPlaylistOpen, setIsPlaylistOpen] = useState(false);

  const currentTrack = PLAYLIST[currentIndex] || PLAYLIST[0];

  const attemptPlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || userPausedRef.current) return;

    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise.then(
        () => {
          setIsPlaying(true);
          setNeedsInteraction(false);
        },
        (err) => {
          if (err?.name === 'AbortError') return;
          setIsPlaying(false);
          setNeedsInteraction(true);
        }
      );
    }
  }, []);

  const goToTrack = useCallback(
    (nextIndex) => {
      userPausedRef.current = false;
      shouldAutoPlayRef.current = true;

      if (nextIndex === currentIndex) {
        const audio = audioRef.current;
        if (audio) {
          audio.currentTime = 0;
          attemptPlay();
        }
        return;
      }

      setCurrentIndex(nextIndex);
    },
    [currentIndex, attemptPlay]
  );
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    audio.volume = 0.5;
    audio.loop = isRepeatOne;
  }, [isRepeatOne]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    audio.load();
    if (shouldAutoPlayRef.current && !userPausedRef.current) {
      attemptPlay();
    }

    return () => {
      audio.pause();
    };
  }, [currentIndex, attemptPlay]);

  useEffect(() => {
    if (!needsInteraction) return;

    const unlockAudio = (event) => {
      if (userPausedRef.current) return;
      if (containerRef.current && containerRef.current.contains(event.target)) {
        return;
      }
      attemptPlay();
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
  }, [needsInteraction, attemptPlay]);

  useEffect(() => {
    if (!isPlaylistOpen) return;

    const handleOutsideClick = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsPlaylistOpen(false);
      }
    };

    window.addEventListener('pointerdown', handleOutsideClick);
    return () => window.removeEventListener('pointerdown', handleOutsideClick);
  }, [isPlaylistOpen]);

  const togglePlayPause = () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!audio.paused) {
      userPausedRef.current = true;
      shouldAutoPlayRef.current = false;
      audio.pause();
      setIsPlaying(false);
      setNeedsInteraction(false);
    } else {
      userPausedRef.current = false;
      shouldAutoPlayRef.current = true;
      attemptPlay();
    }
  };

  const handlePrev = () => {
    const prevIndex = (currentIndex - 1 + PLAYLIST.length) % PLAYLIST.length;
    goToTrack(prevIndex);
  };

  const handleNext = () => {
    const nextIndex = (currentIndex + 1) % PLAYLIST.length;
    goToTrack(nextIndex);
  };

  const toggleRepeatOne = () => {
    setIsRepeatOne((prev) => !prev);
  };

  const handleEnded = () => {
    if (isRepeatOne) {
      const audio = audioRef.current;
      if (audio) {
        audio.currentTime = 0;
        attemptPlay();
      }
      return;
    }

    const nextIndex = (currentIndex + 1) % PLAYLIST.length;
    goToTrack(nextIndex);
  };

  const handleError = () => {
    failedTracksRef.current.add(currentTrack.id);
    if (failedTracksRef.current.size < PLAYLIST.length) {
      const nextIndex = (currentIndex + 1) % PLAYLIST.length;
      goToTrack(nextIndex);
    } else {
      setIsPlaying(false);
      setNeedsInteraction(false);
    }
  };

  const primaryColor = theme?.primary || '#3b82f6';
  const accentColor = theme?.accent || '#60a5fa';

  return (
    <div
      ref={containerRef}
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
      className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-[110] flex flex-col items-end gap-2 max-w-[calc(100vw-2rem)] select-none"
    >
      <audio
        ref={audioRef}
        src={currentTrack.src}
        loop={isRepeatOne}
        preload="auto"
        playsInline
        onPlay={() => {
          failedTracksRef.current.delete(currentTrack.id);
          setIsPlaying(true);
          setNeedsInteraction(false);
        }}
        onPause={() => setIsPlaying(false)}
        onEnded={handleEnded}
        onError={handleError}
      />

      {isPlaylistOpen && (
        <div
          className="w-72 sm:w-80 max-h-60 overflow-y-auto rounded-2xl bg-slate-950/95 backdrop-blur-xl border p-2 shadow-2xl"
          style={{
            borderColor: `${primaryColor}55`,
            boxShadow: `0 12px 40px rgba(0,0,0,0.8), 0 0 24px ${primaryColor}25`,
          }}
        >
          <div className="px-2.5 py-1.5 flex items-center justify-between border-b border-white/10 mb-1">
            <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-slate-400">
              Background Playlist ({PLAYLIST.length})
            </span>
            <span className="text-[9px] font-mono uppercase tracking-wider text-slate-500">
              {isRepeatOne ? 'Repeat 1' : 'Auto Next'}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            {PLAYLIST.map((track, idx) => {
              const isCurrent = idx === currentIndex;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => {
                    goToTrack(idx);
                    setIsPlaylistOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left text-xs font-mono transition-colors cursor-pointer ${
                    isCurrent
                      ? 'bg-white/10 text-white font-bold'
                      : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
                  }`}
                  style={isCurrent ? { color: accentColor } : undefined}
                >
                  <span className="truncate">
                    {idx + 1}. {track.title}
                  </span>
                  {isCurrent && isPlaying && (
                    <span className="flex items-end gap-0.5 h-3 shrink-0" aria-hidden="true">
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
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div
        className="flex items-center gap-2 sm:gap-2.5 px-3 py-2 rounded-full bg-slate-950/90 backdrop-blur-xl border text-xs font-mono text-white transition-all duration-300"
        style={{
          borderColor: isPlaying ? `${primaryColor}80` : 'rgba(255,255,255,0.15)',
          boxShadow: isPlaying
            ? `0 0 24px ${primaryColor}45`
            : '0 8px 30px rgba(0,0,0,0.6)',
        }}
      >
        <button
          type="button"
          onClick={() => setIsPlaylistOpen((prev) => !prev)}
          aria-label="Toggle music playlist"
          title="Playlist"
          className="flex items-center gap-2 min-w-0 px-1 py-0.5 rounded-full hover:bg-white/5 transition-colors cursor-pointer"
        >
          {isPlaying ? (
            <Volume2 size={15} className="shrink-0" style={{ color: accentColor }} />
          ) : (
            <VolumeX size={15} className="shrink-0 text-slate-400" />
          )}
          <div className="flex flex-col items-start min-w-0 max-w-[110px] sm:max-w-[155px]">
            <span className="w-full truncate text-[10px] font-bold tracking-wider text-slate-200 leading-tight">
              {needsInteraction && !isPlaying ? 'Tap to Play Music' : currentTrack.title}
            </span>
            <span className="text-[9px] text-slate-400 leading-tight">
              {currentIndex + 1}/{PLAYLIST.length}
              {isRepeatOne ? ' • Repeat 1' : ''}
            </span>
          </div>
          <ListMusic size={13} className="shrink-0 text-slate-400 hidden sm:block" />
        </button>

        <div className="h-4 w-px bg-white/10 shrink-0" />

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Previous song"
            title="Previous song"
            className="p-1.5 rounded-full text-slate-300 hover:text-white hover:bg-white/10 active:scale-90 transition-all cursor-pointer"
          >
            <SkipBack size={14} />
          </button>

          <button
            type="button"
            onClick={togglePlayPause}
            aria-label={isPlaying ? 'Pause background music' : 'Play background music'}
            title={isPlaying ? 'Pause' : 'Play'}
            className="p-1.5 rounded-full text-white transition-all hover:scale-105 active:scale-95 cursor-pointer"
            style={{
              backgroundColor: isPlaying ? `${primaryColor}35` : 'rgba(255,255,255,0.1)',
              border: `1px solid ${isPlaying ? `${primaryColor}80` : 'rgba(255,255,255,0.15)'}`,
            }}
          >
            {isPlaying ? <Pause size={14} /> : <Play size={14} className="translate-x-[0.5px]" />}
          </button>

          <button
            type="button"
            onClick={handleNext}
            aria-label="Next song"
            title="Next song"
            className="p-1.5 rounded-full text-slate-300 hover:text-white hover:bg-white/10 active:scale-90 transition-all cursor-pointer"
          >
            <SkipForward size={14} />
          </button>

          <button
            type="button"
            onClick={toggleRepeatOne}
            aria-label={isRepeatOne ? 'Disable repeat one song' : 'Repeat one song'}
            aria-pressed={isRepeatOne}
            title={isRepeatOne ? 'Repeat One: ON' : 'Repeat One: OFF (Auto Next)'}
            className="p-1.5 rounded-full transition-all active:scale-90 cursor-pointer"
            style={
              isRepeatOne
                ? {
                    color: accentColor,
                    backgroundColor: `${primaryColor}30`,
                    border: `1px solid ${primaryColor}70`,
                  }
                : {
                    color: '#94a3b8',
                    border: '1px solid transparent',
                  }
            }
          >
            {isRepeatOne ? <Repeat1 size={14} /> : <Repeat size={14} />}
          </button>
        </div>
      </div>
    </div>
  );
};

export default BackgroundMusic;
