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
  // A 30 ms click: white noise with a 4 ms exponential decay (the contact of piece and board).
  const len = Math.floor(ctx.sampleRate * 0.03);
  noise = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = noise.getChannelData(0);
  const tau = ctx.sampleRate * 0.004;
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / tau);
  return ctx;
}

/**
 * A piece set down on a wooden board: a short soft click plus three damped wood resonances.
 * No pitch slide and nothing longer than ~80 ms, so it reads as a "tock", not a beep.
 * `tone` > 1 is brighter and higher (captures), < 1 darker.
 */
function knock(c: AudioContext, t: number, gain: number, tone = 1): void {
  const out = c.createGain();
  out.gain.value = gain;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 3200 * tone;
  lp.Q.value = 0.5;
  lp.connect(out).connect(c.destination);
  if (noise) {
    const src = c.createBufferSource();
    src.buffer = noise;
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 700;
    const g = c.createGain();
    g.gain.value = 0.35;
    src.connect(hp).connect(g).connect(lp);
    src.start(t);
  }
  const modes: Array<[number, number, number]> = [
    [430, 1, 0.075],
    [1010, 0.55, 0.045],
    [2150, 0.25, 0.025],
  ];
  for (const [hz, amp, decay] of modes) {
    const osc = c.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = hz * tone;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(amp, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    osc.connect(g).connect(lp);
    osc.start(t);
    osc.stop(t + decay + 0.02);
  }
}

/** A quiet, soft-edged bell tone added to the knock on check. */
function chime(c: AudioContext, t: number, hz: number, gain: number): void {
  const osc = c.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = hz;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  osc.connect(g).connect(c.destination);
  osc.start(t);
  osc.stop(t + 0.2);
}

/** Plays a move sound unless muted. Never throws. */
export function playSound(kind: MoveSound): void {
  if (isMuted()) return;
  try {
    const c = context();
    if (!c) return;
    if (c.state === 'suspended') void c.resume();
    const t = c.currentTime + 0.005;
    if (kind === 'move') knock(c, t, 0.5);
    else if (kind === 'capture') {
      // Two contacts: the taken piece knocked away, then the capturing piece set down.
      knock(c, t, 0.42, 1.35);
      knock(c, t + 0.035, 0.5, 0.95);
    } else {
      knock(c, t, 0.5);
      chime(c, t + 0.03, 880, 0.07);
    }
  } catch {
    /* audio unavailable: stay silent */
  }
}
