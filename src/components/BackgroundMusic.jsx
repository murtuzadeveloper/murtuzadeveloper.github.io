import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  RotateCw,
  Repeat,
  Repeat1,
  ListMusic,
  Volume2,
  VolumeX,
} from 'lucide-react';

const EQUALIZER_BAR_COUNT = 28;
const SEEK_STEP_SECONDS = 10;

const getEqualizerColors = (index, total) => {
  const ratio = index / Math.max(1, total - 1);
  const hueStart = Math.round(185 + ratio * 195); // cyan -> blue -> violet -> pink -> orange -> emerald
  const hueEnd = (hueStart + 32) % 360;
  return {
    bottom: `hsl(${hueStart % 360}, 95%, 52%)`,
    mid: `hsl(${(hueStart + 16) % 360}, 100%, 62%)`,
    top: `hsl(${hueEnd}, 100%, 72%)`,
    glow: `hsla(${hueStart % 360}, 100%, 60%, 0.65)`,
  };
};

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

const formatTime = (seconds) => {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSeconds = Math.floor(seconds);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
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
  const barRefs = useRef([]);
  const peakRefs = useRef([]);
  const audioCtxRef = useRef(null);
  const analyserRef = useRef(null);
  const freqDataRef = useRef(null);
  const sourceConnectedRef = useRef(false);
  const rafRef = useRef(null);
  const userPausedRef = useRef(false);
  const shouldAutoPlayRef = useRef(true);
  const failedTracksRef = useRef(new Set());
  const isSeekingRef = useRef(false);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isRepeatOne, setIsRepeatOne] = useState(false);
  const [needsInteraction, setNeedsInteraction] = useState(false);
  const [isPlaylistOpen, setIsPlaylistOpen] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const currentTrack = PLAYLIST[currentIndex] || PLAYLIST[0];

  /**
   * Lazily initializes Web Audio API frequency analysis only after AudioContext
   * can run, so browser autoplay policies never mute <audio> playback.
   */
  const ensureAudioAnalyser = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || sourceConnectedRef.current) return;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (ctx.state !== 'running' || sourceConnectedRef.current) return;

      const source = ctx.createMediaElementSource(audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);
      analyser.connect(ctx.destination);

      analyserRef.current = analyser;
      freqDataRef.current = new Uint8Array(analyser.frequencyBinCount);
      sourceConnectedRef.current = true;
    } catch {
      // Fallback procedural equalizer remains active if Web Audio is unavailable.
    }
  }, []);

  const attemptPlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || userPausedRef.current) return;

    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }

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
      setCurrentTime(0);

      if (nextIndex === currentIndex) {
        const audio = audioRef.current;
        if (audio) {
          audio.currentTime = 0;
          attemptPlay();
        }
        return;
      }

      setDuration(0);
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
      ensureAudioAnalyser();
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
  }, [needsInteraction, attemptPlay, ensureAudioAnalyser]);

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

  useEffect(() => {
    const barLevels = new Float32Array(EQUALIZER_BAR_COUNT).fill(0.14);
    const peakLevels = new Float32Array(EQUALIZER_BAR_COUNT).fill(0.16);

    const renderEqualizer = (timestamp) => {
      const analyser = analyserRef.current;
      const freqData = freqDataRef.current;
      const hasLiveSignal =
        isPlaying &&
        analyser &&
        freqData &&
        audioCtxRef.current?.state === 'running';

      if (hasLiveSignal) {
        analyser.getByteFrequencyData(freqData);
      }

      for (let i = 0; i < EQUALIZER_BAR_COUNT; i += 1) {
        let targetLevel = 0.1;

        if (isPlaying) {
          if (hasLiveSignal) {
            const binIndex = Math.min(
              freqData.length - 1,
              Math.floor((i / EQUALIZER_BAR_COUNT) * (freqData.length * 0.85))
            );
            targetLevel = Math.max(0.14, freqData[binIndex] / 255);
          } else {
            const t = timestamp * 0.006;
            const centerBias = 1 - Math.abs((i / (EQUALIZER_BAR_COUNT - 1)) * 2 - 1) * 0.22;
            const waveA = Math.sin(t + i * 0.48) * 0.3;
            const waveB = Math.cos(t * 1.55 - i * 0.32) * 0.22;
            const waveC = Math.sin(t * 2.2 + i * 0.9) * 0.12;
            targetLevel = Math.min(0.98, Math.max(0.14, (0.5 + waveA + waveB + waveC) * centerBias));
          }
        }

        const smoothing = isPlaying ? 0.34 : 0.14;
        barLevels[i] += (targetLevel - barLevels[i]) * smoothing;

        if (barLevels[i] >= peakLevels[i]) {
          peakLevels[i] = barLevels[i];
        } else {
          peakLevels[i] = Math.max(barLevels[i], peakLevels[i] - (isPlaying ? 0.012 : 0.02));
        }

        const barEl = barRefs.current[i];
        if (barEl) {
          const pct = Math.round(barLevels[i] * 100);
          barEl.style.height = `${pct}%`;
          barEl.style.opacity = isPlaying ? `${0.55 + barLevels[i] * 0.45}` : '0.32';
        }

        const peakEl = peakRefs.current[i];
        if (peakEl) {
          const peakBottom = Math.min(96, Math.round(peakLevels[i] * 100));
          peakEl.style.bottom = `${peakBottom}%`;
          peakEl.style.opacity = isPlaying ? '0.95' : '0.25';
        }
      }

      rafRef.current = requestAnimationFrame(renderEqualizer);
    };

    rafRef.current = requestAnimationFrame(renderEqualizer);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying]);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const togglePlayPause = () => {
    const audio = audioRef.current;
    if (!audio) return;

    ensureAudioAnalyser();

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

  const seekBy = (deltaSeconds) => {
    const audio = audioRef.current;
    if (!audio) return;

    const maxDuration = Number.isFinite(audio.duration) ? audio.duration : duration;
    const nextTime = Math.min(
      maxDuration || Infinity,
      Math.max(0, (audio.currentTime || 0) + deltaSeconds)
    );
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const handleTimelineChange = (event) => {
    const nextTime = Number(event.target.value);
    setCurrentTime(nextTime);
    const audio = audioRef.current;
    if (audio) {
      audio.currentTime = nextTime;
    }
  };

  const handlePrev = () => {
    ensureAudioAnalyser();
    const prevIndex = (currentIndex - 1 + PLAYLIST.length) % PLAYLIST.length;
    goToTrack(prevIndex);
  };

  const handleNext = () => {
    ensureAudioAnalyser();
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
        setCurrentTime(0);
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
  const progressPercent =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  return (
    <div
      ref={containerRef}
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
      className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-[110] flex flex-col items-end gap-2 w-[calc(100vw-2rem)] sm:w-[410px] select-none"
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
        onLoadedMetadata={(e) => {
          const nextDuration = e.currentTarget.duration;
          if (Number.isFinite(nextDuration)) setDuration(nextDuration);
        }}
        onDurationChange={(e) => {
          const nextDuration = e.currentTarget.duration;
          if (Number.isFinite(nextDuration)) setDuration(nextDuration);
        }}
        onTimeUpdate={(e) => {
          if (!isSeekingRef.current) {
            setCurrentTime(e.currentTarget.currentTime || 0);
          }
        }}
        onEnded={handleEnded}
        onError={handleError}
      />

      {isPlaylistOpen && (
        <div
          className="w-full max-h-60 overflow-y-auto rounded-2xl bg-slate-950/95 backdrop-blur-xl border p-2 shadow-2xl"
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
                    ensureAudioAnalyser();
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
        className="w-full flex flex-col gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-950/90 backdrop-blur-xl border text-xs font-mono text-white transition-all duration-300"
        style={{
          borderColor: isPlaying ? `${primaryColor}80` : 'rgba(255,255,255,0.15)',
          boxShadow: isPlaying
            ? `0 0 24px ${primaryColor}45`
            : '0 8px 30px rgba(0,0,0,0.6)',
        }}
      >
        {/* Top Row: Track Info + Transport Controls */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setIsPlaylistOpen((prev) => !prev)}
            aria-label="Toggle music playlist"
            title="Playlist"
            className="flex items-center gap-2 min-w-0 px-1 py-0.5 rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
          >
            {isPlaying ? (
              <Volume2 size={15} className="shrink-0" style={{ color: accentColor }} />
            ) : (
              <VolumeX size={15} className="shrink-0 text-slate-400" />
            )}
            <div className="flex flex-col items-start min-w-0">
              <span className="w-full truncate text-[11px] font-bold tracking-wider text-slate-200 leading-tight">
                {needsInteraction && !isPlaying ? 'Tap to Play Music' : currentTrack.title}
              </span>
              <span className="text-[9px] text-slate-400 leading-tight">
                {currentIndex + 1}/{PLAYLIST.length}
                {isRepeatOne ? ' • Repeat 1' : ''}
              </span>
            </div>
            <ListMusic size={13} className="shrink-0 text-slate-400" />
          </button>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous song"
              title="Previous song"
              className="p-1.5 rounded-full text-slate-300 hover:text-white hover:bg-white/10 active:scale-90 transition-all cursor-pointer"
            >
              <SkipBack size={13} />
            </button>

            <button
              type="button"
              onClick={() => seekBy(-SEEK_STEP_SECONDS)}
              aria-label="Rewind 10 seconds"
              title="Rewind 10s"
              className="p-1.5 rounded-full text-slate-300 hover:text-white hover:bg-white/10 active:scale-90 transition-all cursor-pointer"
            >
              <RotateCcw size={13} />
            </button>

            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={isPlaying ? 'Pause background music' : 'Play background music'}
              title={isPlaying ? 'Pause' : 'Play'}
              className="p-1.5 rounded-full text-white transition-all hover:scale-105 active:scale-95 cursor-pointer mx-0.5"
              style={{
                backgroundColor: isPlaying ? `${primaryColor}35` : 'rgba(255,255,255,0.1)',
                border: `1px solid ${isPlaying ? `${primaryColor}80` : 'rgba(255,255,255,0.15)'}`,
              }}
            >
              {isPlaying ? <Pause size={13} /> : <Play size={13} className="translate-x-[0.5px]" />}
            </button>

            <button
              type="button"
              onClick={() => seekBy(SEEK_STEP_SECONDS)}
              aria-label="Forward 10 seconds"
              title="Forward 10s"
              className="p-1.5 rounded-full text-slate-300 hover:text-white hover:bg-white/10 active:scale-90 transition-all cursor-pointer"
            >
              <RotateCw size={13} />
            </button>

            <button
              type="button"
              onClick={handleNext}
              aria-label="Next song"
              title="Next song"
              className="p-1.5 rounded-full text-slate-300 hover:text-white hover:bg-white/10 active:scale-90 transition-all cursor-pointer"
            >
              <SkipForward size={13} />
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
              {isRepeatOne ? <Repeat1 size={13} /> : <Repeat size={13} />}
            </button>
          </div>
        </div>

        {/* Colorful Spectrum Equalizer Visualization */}
        <div
          className="relative h-20 sm:h-24 w-full flex items-end gap-[3px] px-2.5 py-2 rounded-xl bg-slate-950/90 border border-white/10 overflow-hidden"
          style={{
            boxShadow: isPlaying
              ? `inset 0 0 24px ${primaryColor}22, 0 0 16px rgba(168, 85, 247, 0.16)`
              : 'inset 0 0 14px rgba(0, 0, 0, 0.6)',
          }}
          aria-hidden="true"
        >
          {/* Ambient neon backdrop glow */}
          <div
            className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${
              isPlaying ? 'opacity-100' : 'opacity-20'
            }`}
            style={{
              background:
                'radial-gradient(circle at 20% 85%, rgba(6,182,212,0.22), transparent 45%), radial-gradient(circle at 55% 80%, rgba(168,85,247,0.24), transparent 48%), radial-gradient(circle at 85% 85%, rgba(249,115,22,0.22), transparent 45%)',
            }}
          />

          {/* Subtle analyzer grid lines */}
          <div className="pointer-events-none absolute inset-x-2 inset-y-2 flex flex-col justify-between opacity-20">
            <div className="border-t border-white/20" />
            <div className="border-t border-white/20" />
            <div className="border-t border-white/20" />
          </div>

          {Array.from({ length: EQUALIZER_BAR_COUNT }).map((_, index) => {
            const colors = getEqualizerColors(index, EQUALIZER_BAR_COUNT);
            return (
              <div key={index} className="relative flex-1 h-full flex items-end">
                <span
                  ref={(el) => {
                    barRefs.current[index] = el;
                  }}
                  className="w-full rounded-t-full rounded-b-[2px] transition-[opacity] duration-150"
                  style={{
                    height: '14%',
                    background: `linear-gradient(to top, ${colors.bottom}, ${colors.mid}, ${colors.top})`,
                    boxShadow: isPlaying ? `0 0 10px ${colors.glow}` : 'none',
                  }}
                />
                <span
                  ref={(el) => {
                    peakRefs.current[index] = el;
                  }}
                  className="absolute left-0 right-0 h-[2.5px] rounded-full"
                  style={{
                    bottom: '16%',
                    backgroundColor: '#ffffff',
                    boxShadow: isPlaying ? `0 0 8px ${colors.top}` : 'none',
                  }}
                />
              </div>
            );
          })}
        </div>

        {/* Interactive Seek Timeline */}
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-slate-400 tabular-nums w-8 shrink-0">
            {formatTime(currentTime)}
          </span>
          <div className="relative flex-1 flex items-center h-4">
            <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-75"
                style={{
                  width: `${progressPercent}%`,
                  background: `linear-gradient(to right, ${primaryColor}, ${accentColor})`,
                  boxShadow: `0 0 8px ${primaryColor}80`,
                }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={duration > 0 ? duration : 0}
              step={0.1}
              value={Math.min(currentTime, duration || 0)}
              disabled={duration <= 0}
              aria-label="Seek music timeline"
              onMouseDown={() => {
                isSeekingRef.current = true;
              }}
              onTouchStart={() => {
                isSeekingRef.current = true;
              }}
              onChange={handleTimelineChange}
              onMouseUp={() => {
                isSeekingRef.current = false;
              }}
              onTouchEnd={() => {
                isSeekingRef.current = false;
              }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-default"
            />
          </div>
          <span className="text-[10px] text-slate-400 tabular-nums w-8 text-right shrink-0">
            {formatTime(duration)}
          </span>
        </div>
      </div>
    </div>
  );
};

export default BackgroundMusic;
