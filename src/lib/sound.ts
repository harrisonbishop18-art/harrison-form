// Short beeps for timers (iOS has no vibration API for web apps).
let ctx: AudioContext | null = null;

/** Call from a user gesture (e.g. Start button) so iOS allows audio later. */
export function unlockAudio() {
  try {
    // Mix with Spotify/Apple Music instead of pausing it (iOS 17+).
    const n = navigator as Navigator & { audioSession?: { type: string } };
    if (n.audioSession) n.audioSession.type = 'ambient';
    ctx = ctx ?? new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    /* audio unavailable */
  }
}

export function beep(times = 2, freq = 880) {
  try {
    unlockAudio();
    if (!ctx) return;
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = freq;
      o.connect(g);
      g.connect(ctx.destination);
      const t = ctx.currentTime + i * 0.25;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.start(t);
      o.stop(t + 0.2);
    }
    navigator.vibrate?.(200);
  } catch {
    /* ignore */
  }
}
