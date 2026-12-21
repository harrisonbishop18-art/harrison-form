/**
 * Rest-timer sound and lock-screen countdown.
 *
 * iOS web apps can't put a live timer on the lock screen directly, and JS
 * timers stop when the phone locks. Two modes:
 *
 *  - 'lock': play a generated audio track exactly as long as the rest, with
 *    beeps baked in at 3, 2, 1 and a long beep at 0. iOS keeps audio playing
 *    when the phone is locked, so the beeps still sound, and the lock screen's
 *    "Now Playing" card shows "Rest" with a progress bar and time remaining.
 *    Catch: like any audio app, it pauses other music (Spotify etc.).
 *
 *  - 'beeps': same beeps through Web Audio, mixed over your music. Only works
 *    while FORM is open on screen (the app keeps the screen awake).
 */
import { getState } from './store';

export type RestAlert = 'lock' | 'beeps';
export const restAlert = (): RestAlert => getState().settings.restAlert ?? 'beeps';

const RATE = 8000;
const SHORT = { f: 880, len: 0.16 };
const LONG = { f: 1320, len: 0.6 };

type AudioSessionNav = Navigator & { audioSession?: { type: string } };
function setSession(type: 'playback' | 'ambient') {
  try {
    const n = navigator as AudioSessionNav;
    if (n.audioSession) n.audioSession.type = type;
  } catch {
    /* unsupported */
  }
}

/** 8-bit mono WAV: silence, short beeps at end-3/-2/-1, long beep at end. */
export function restWav(sec: number): Blob {
  const total = Math.max(1, sec) + LONG.len + 0.1;
  const n = Math.round(total * RATE);
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  str(36, 'data'); v.setUint32(40, n, true);
  const data = new Uint8Array(buf, 44);
  data.fill(128);
  const tone = (at: number, { f, len }: { f: number; len: number }) => {
    if (at < 0) return;
    const s0 = Math.round(at * RATE);
    const sn = Math.round(len * RATE);
    for (let i = 0; i < sn && s0 + i < n; i++) {
      const env = Math.min(1, i / 80, (sn - i) / 80); // 10 ms fade in/out, no clicks
      data[s0 + i] = 128 + Math.round(100 * env * Math.sin((2 * Math.PI * f * i) / RATE));
    }
  };
  for (const k of [3, 2, 1]) tone(sec - k, SHORT);
  tone(sec, LONG);
  return new Blob([buf], { type: 'audio/wav' });
}

let el: HTMLAudioElement | null = null;
let url: string | null = null;
let onSkip: (() => void) | null = null;

function ms() {
  return 'mediaSession' in navigator ? navigator.mediaSession : null;
}

/** Start (or restart) the rest sound. Call from the tap that ends a set, so iOS allows playback. */
export function startRestSound(sec: number, label: string, skip: () => void) {
  onSkip = skip;
  if (restAlert() === 'beeps') {
    stopTrack();
    scheduleBeeps(sec);
    return;
  }
  cancelBeeps();
  setSession('playback');
  try {
    el = el ?? new Audio();
    el.setAttribute('playsinline', '');
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(restWav(sec));
    el.src = url;
    void el.play().catch(() => scheduleBeeps(sec)); // fall back to in-app beeps
    const m = ms();
    if (m) {
      m.metadata = new MediaMetadata({
        title: `Rest · ${fmt(sec)}`,
        artist: label,
        album: 'FORM',
        artwork: [{ src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
      });
      m.playbackState = 'playing';
      try {
        m.setPositionState({ duration: el.duration || sec + LONG.len + 0.1, position: 0, playbackRate: 1 });
      } catch {
        /* older iOS */
      }
      el.onloadedmetadata = () => {
        try {
          m.setPositionState({ duration: el!.duration, position: el!.currentTime, playbackRate: 1 });
        } catch {
          /* ignore */
        }
      };
      const end = () => onSkip?.();
      for (const a of ['pause', 'nexttrack', 'stop'] as MediaSessionAction[]) {
        try {
          m.setActionHandler(a, end);
        } catch {
          /* unsupported action */
        }
      }
    }
  } catch {
    scheduleBeeps(sec);
  }
}

export function stopRestSound() {
  stopTrack();
  cancelBeeps();
}

function stopTrack() {
  if (el) {
    el.pause();
    el.removeAttribute('src');
    el.load();
  }
  if (url) URL.revokeObjectURL(url);
  url = null;
  const m = ms();
  if (m) {
    m.metadata = null;
    m.playbackState = 'none';
    for (const a of ['pause', 'nexttrack', 'stop'] as MediaSessionAction[]) {
      try {
        m.setActionHandler(a, null);
      } catch {
        /* ignore */
      }
    }
  }
}

// ---- in-app beeps (mixed with music) ----
let ctx: AudioContext | null = null;
let scheduled: OscillatorNode[] = [];

function context() {
  ctx = ctx ?? new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function scheduleBeeps(sec: number) {
  cancelBeeps();
  try {
    setSession('ambient');
    const c = context();
    const now = c.currentTime;
    const at = (t: number, { f, len }: { f: number; len: number }) => {
      if (t < 0) return;
      const o = c.createOscillator();
      const g = c.createGain();
      o.frequency.value = f;
      o.connect(g);
      g.connect(c.destination);
      const s = now + t;
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(0.35, s + 0.01);
      g.gain.setValueAtTime(0.35, s + len - 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, s + len);
      o.start(s);
      o.stop(s + len + 0.02);
      scheduled.push(o);
    };
    for (const k of [3, 2, 1]) at(sec - k, SHORT);
    at(sec, LONG);
  } catch {
    /* audio unavailable */
  }
}

function cancelBeeps() {
  for (const o of scheduled) {
    try {
      o.stop();
    } catch {
      /* already stopped */
    }
  }
  scheduled = [];
}

function fmt(s: number) {
  return `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
}
