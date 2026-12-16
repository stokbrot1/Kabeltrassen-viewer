/**
 * Move sounds, synthesised with the Web Audio API (no sound files).
 * The audio context is created lazily on the first sound, which always follows a tap,
 * click or key press, so browsers allow it to start. Mute is remembered on this device.
 */
export type MoveSound = 'move' | 'capture' | 'check';

const MUTE_KEY = 'kibitz.muted';
let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

export function isMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    /* storage blocked: the choice lasts for this visit only */
  }
}

/** The kind of sound for a SAN move. */
export function soundForSan(san: string): MoveSound {
  if (/[+#]/.test(san)) return 'check';
  if (san.includes('x')) return 'capture';
  return 'move';
}

function context(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
  } catch {
    return null;
  }
  const len = Math.floor(ctx.sampleRate * 0.12);
  noise = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  return ctx;
}

/** A short wooden knock: filtered noise plus a low body tone. */
function knock(c: AudioContext, t: number, gain: number, freq: number, bodyHz: number): void {
  if (noise) {
    const src = c.createBufferSource();
    src.buffer = noise;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq;
    bp.Q.value = 1.4;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    src.connect(bp).connect(g).connect(c.destination);
    src.start(t);
    src.stop(t + 0.12);
  }
  const osc = c.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(bodyHz * 1.6, t);
  osc.frequency.exponentialRampToValueAtTime(bodyHz, t + 0.05);
  const og = c.createGain();
  og.gain.setValueAtTime(gain * 0.55, t);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
  osc.connect(og).connect(c.destination);
  osc.start(t);
  osc.stop(t + 0.1);
}

function chime(c: AudioContext, t: number, hz: number, gain: number): void {
  const osc = c.createOscillator();
  osc.type = 'triangle';
  osc.frequency.value = hz;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  osc.connect(g).connect(c.destination);
  osc.start(t);
  osc.stop(t + 0.25);
}

/** Plays a move sound unless muted. Never throws. */
export function playSound(kind: MoveSound): void {
  if (isMuted()) return;
  try {
    const c = context();
    if (!c) return;
    if (c.state === 'suspended') void c.resume();
    const t = c.currentTime + 0.005;
    if (kind === 'move') knock(c, t, 0.5, 1800, 170);
    else if (kind === 'capture') {
      knock(c, t, 0.55, 2400, 150);
      knock(c, t + 0.045, 0.4, 1300, 120);
    } else {
      knock(c, t, 0.45, 1800, 170);
      chime(c, t + 0.02, 988, 0.12);
      chime(c, t + 0.08, 1319, 0.09);
    }
  } catch {
    /* audio unavailable: stay silent */
  }
}
