/**
 * Synthesized thermal-printer sound effects using the native Web Audio API.
 * No audio files and no dependencies. Every entry point fails silently when
 * audio is unavailable, blocked by autoplay policy, or reduced motion is on.
 */

export const PRINTER_FEED_DURATION_MS = 9500;

export interface PrinterAudioEnvironment {
  createContext?: () => AudioContext;
  matchMedia?: (query: string) => { matches: boolean };
  remainingMs?: number;
}

type StoppableNode = {
  stop?: (when?: number) => void;
  disconnect?: () => void;
};

const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

let sharedContext: AudioContext | null = null;
let activeCleanup: (() => void) | null = null;
let audioBlocked = false;

function createContext(env?: PrinterAudioEnvironment): AudioContext | null {
  if (env?.createContext) return env.createContext();
  if (sharedContext && sharedContext.state !== 'closed') return sharedContext;
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  sharedContext = new Ctor();
  return sharedContext;
}

function resumeIfNeeded(context: AudioContext): void {
  const state = context.state as string;
  if ((state === 'suspended' || state === 'interrupted') && typeof context.resume === 'function') {
    void context.resume().then(
      () => {
        audioBlocked = (context.state as string) !== 'running';
      },
      () => {
        audioBlocked = true;
      }
    );
  } else {
    audioBlocked = state !== 'running';
  }
}

function unlockIosSilentSwitch(): void {
  if (typeof navigator !== 'undefined' && 'audioSession' in navigator) {
    try {
      (navigator as unknown as { audioSession?: { type?: string } }).audioSession!.type = 'playback';
    } catch {
      // Ignore if audioSession is read-only.
    }
  }
  if (typeof Audio !== 'undefined') {
    try {
      const el = new Audio(SILENT_WAV_DATA_URI);
      (el as unknown as { playsInline?: boolean }).playsInline = true;
      el.volume = 0.01;
      void el.play().catch(() => {});
    } catch {
      // Ignore HTML5 audio unlock errors.
    }
  }
}

/** Returns true if autoplay was rejected or AudioContext is not running. */
export function isPrinterAudioBlocked(): boolean {
  if (audioBlocked) return true;
  if (!sharedContext || sharedContext.state === 'closed') return true;
  return (sharedContext.state as string) !== 'running';
}

/** Create and unlock the shared AudioContext inside a user gesture. */
export function primePrinterAudio(env?: PrinterAudioEnvironment): void {
  try {
    unlockIosSilentSwitch();
    const context = createContext(env);
    if (!context) return;
    resumeIfNeeded(context);
  } catch {
    // Audio is an enhancement; failures must never affect ordering.
  }
}

/** Stop any currently scheduled printer sound immediately. */
export function stopPrinterSound(): void {
  const cleanup = activeCleanup;
  activeCleanup = null;
  if (!cleanup) return;
  try {
    cleanup();
  } catch {
    // Ignore cleanup failures from closed or already-ended audio nodes.
  }
}

function scheduleOscillator(
  context: AudioContext,
  sources: StoppableNode[],
  nodes: StoppableNode[],
  type: OscillatorType,
  frequency: number,
  startAt: number,
  duration: number,
  peakGain: number
): void {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, startAt);
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(peakGain, startAt + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + duration + 0.01);
  sources.push(oscillator);
  nodes.push(gain);
}

function schedulePaperTear(
  context: AudioContext,
  sources: StoppableNode[],
  nodes: StoppableNode[],
  tearAt: number
): void {
  const tearDuration = 0.16;
  const sampleCount = Math.max(1, Math.floor(context.sampleRate * tearDuration));
  const buffer = context.createBuffer(1, sampleCount, context.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < channel.length; i += 1) {
    channel[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / channel.length, 1.4);
  }
  const noise = context.createBufferSource();
  noise.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.setValueAtTime(1600, tearAt);
  filter.Q.setValueAtTime(0.9, tearAt);
  const tearGain = context.createGain();
  tearGain.gain.setValueAtTime(0.0001, tearAt);
  tearGain.gain.linearRampToValueAtTime(0.48, tearAt + 0.012);
  tearGain.gain.exponentialRampToValueAtTime(0.0001, tearAt + tearDuration);
  noise.connect(filter);
  filter.connect(tearGain);
  tearGain.connect(context.destination);
  noise.start(tearAt);
  noise.stop(tearAt + tearDuration + 0.01);
  sources.push(noise);
  nodes.push(filter, tearGain);
}

/**
 * Schedule rhythmic thermal stepper-motor ticks/whirs synced to the 4.0s
 * stepped upward feed, plus a crisp paper-rip sound at tear-off.
 */
export function playPrinterFeedSound(env?: PrinterAudioEnvironment): () => void {
  stopPrinterSound();
  try {
    const context = createContext(env);
    if (!context) return () => {};
    resumeIfNeeded(context);

    const sources: StoppableNode[] = [];
    const nodes: StoppableNode[] = [];
    const feedStart = context.currentTime + 0.015;
    const totalMs =
      typeof env?.remainingMs === 'number' && env.remainingMs > 0
        ? Math.min(PRINTER_FEED_DURATION_MS, env.remainingMs)
        : PRINTER_FEED_DURATION_MS;
    const feedSeconds = totalMs / 1000;

    // Rhythmic stepper-motor ticks + whirs aligned to the stepped feed.
    const stepCount = Math.max(1, Math.round((totalMs / PRINTER_FEED_DURATION_MS) * 48));
    for (let i = 0; i < stepCount; i += 1) {
      const fraction = 0.015 + (i / stepCount) * 0.92;
      const at = feedStart + fraction * feedSeconds;
      // Stepped motor whir.
      scheduleOscillator(context, sources, nodes, 'sawtooth', 90 + (i % 3) * 4, at, 0.075, 0.28);
      // Crisp thermal head / stepper tick.
      scheduleOscillator(context, sources, nodes, 'square', 1780 + (i % 2) * 140, at, 0.022, 0.15);
    }

    // Crisp paper tear right as the receipt clears the slot (~9.5s).
    schedulePaperTear(context, sources, nodes, feedStart + feedSeconds * 0.96);

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      for (const source of sources) {
        try {
          source.stop?.();
        } catch {
          // Node may have already ended.
        }
      }
      for (const node of [...sources, ...nodes]) {
        try {
          node.disconnect?.();
        } catch {
          // Ignore disconnect failures.
        }
      }
      if (activeCleanup === cleanup) activeCleanup = null;
    };
    activeCleanup = cleanup;
    return cleanup;
  } catch {
    return () => {};
  }
}
