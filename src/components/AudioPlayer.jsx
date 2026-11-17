import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, Loader2 } from 'lucide-react';

const SPEEDS = [1, 1.5, 2];
const SPEED_KEY = 'manager_audio_speed';

const readSpeed = () => {
  try {
    const v = Number(localStorage.getItem(SPEED_KEY));
    return SPEEDS.includes(v) ? v : 1;
  } catch {
    return 1;
  }
};

// Only one memo plays at a time across the app
let activeAudio = null;

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Voice memo player: play/pause, draggable progress, 1× / 1.5× / 2× speed
 * (remembered on this device) and time left.
 *
 * @param {string}   src         local URL ('' when the file is only in Drive)
 * @param {Function} resolveSrc  async () => url; downloads the file on first play
 * @param {string}   name
 * @param {number}   duration    seconds recorded at capture time (fallback: browser
 *                               recordings often report an unknown length)
 */
export function AudioPlayer({ src, resolveSrc, name = 'Voice memo', duration: knownDuration = 0, className = '' }) {
  const audioRef = useRef(null);
  const [url, setUrl] = useState(src || '');
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [current, setCurrent] = useState(0);
  const [mediaDuration, setMediaDuration] = useState(0);
  const [speed, setSpeed] = useState(readSpeed);

  useEffect(() => { if (src && src !== url) setUrl(src); }, [src]); // eslint-disable-line react-hooks/exhaustive-deps

  const duration = Number.isFinite(mediaDuration) && mediaDuration > 0 ? mediaDuration : knownDuration || 0;

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = speed;
  }, [speed, url]);

  useEffect(() => () => {
    if (activeAudio === audioRef.current) activeAudio = null;
  }, []);

  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      return;
    }
    let playUrl = url;
    if (!playUrl && resolveSrc) {
      setLoading(true);
      playUrl = await resolveSrc();
      setLoading(false);
      if (!playUrl) return;
      setUrl(playUrl);
      audio.src = playUrl;
    }
    if (!playUrl) return;
    if (activeAudio && activeAudio !== audio) activeAudio.pause();
    activeAudio = audio;
    audio.playbackRate = speed;
    try {
      await audio.play();
    } catch (err) {
      console.warn('Audio playback failed:', err);
    }
  };

  const cycleSpeed = () => {
    setSpeed(prev => {
      const next = SPEEDS[(SPEEDS.indexOf(prev) + 1) % SPEEDS.length];
      try { localStorage.setItem(SPEED_KEY, String(next)); } catch { /* ignore */ }
      return next;
    });
  };

  const seek = (value) => {
    const audio = audioRef.current;
    if (!audio || !url) return;
    audio.currentTime = value;
    setCurrent(value);
  };

  const remaining = Math.max(0, duration - current);

  return (
    <div className={`p-2.5 bg-black border border-neutral-800 rounded-xl flex items-center gap-2.5 ${className}`}>
      <audio
        ref={audioRef}
        src={url || undefined}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setCurrent(0); }}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setMediaDuration(e.currentTarget.duration)}
        onDurationChange={(e) => setMediaDuration(e.currentTarget.duration)}
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? `Pause ${name}` : `Play ${name}`}
        className="p-2 rounded-lg bg-white text-black hover:bg-neutral-200 transition shrink-0"
      >
        {loading ? <Loader2 size={14} className="animate-spin" /> : playing ? <Pause size={14} /> : <Play size={14} />}
      </button>
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold text-white truncate">{name}</span>
          <span className="font-mono text-neutral-500 shrink-0">
            {current > 0 ? `-${formatTime(remaining)}` : formatTime(duration)}
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={Math.min(current, duration || 0)}
          onChange={(e) => seek(Number(e.target.value))}
          disabled={!url || !duration}
          aria-label={`Seek ${name}`}
          className="w-full h-1 accent-white cursor-pointer disabled:cursor-default disabled:opacity-40"
        />
      </div>
      <button
        type="button"
        onClick={cycleSpeed}
        aria-label={`Playback speed ${speed}×`}
        title="Playback speed"
        className="shrink-0 w-10 py-1 rounded-md border border-neutral-800 hover:border-neutral-600 text-[11px] font-mono text-neutral-300 hover:text-white transition"
      >
        {speed}×
      </button>
    </div>
  );
}
