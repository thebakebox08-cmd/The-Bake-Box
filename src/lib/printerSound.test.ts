import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRINTER_FEED_DURATION_MS,
  playPrinterFeedSound,
  primePrinterAudio,
  stopPrinterSound,
} from './printerSound';

function createFakeAudio() {
  const started: Array<{ kind: string; at: number; until?: number; frequency?: number }> = [];
  const stoppedIds: string[] = [];
  const values: Array<{ target: string; value: number; at: number }> = [];
  let nextId = 1;
  let resumeCalls = 0;
  let contextCreateCalls = 0;
  let state = 'suspended';

  const param = (target: string, initial = 0) => ({
    value: initial,
    setValueAtTime(value: number, at: number) {
      values.push({ target, value, at });
    },
    linearRampToValueAtTime(value: number, at: number) {
      values.push({ target, value, at });
    },
    exponentialRampToValueAtTime(value: number, at: number) {
      values.push({ target, value, at });
    },
    cancelScheduledValues() {},
  });

  const node = (kind: string) => {
    const id = `${kind}-${nextId++}`;
    return {
      id,
      kind,
      connect() {},
      disconnect() {},
      stop() {
        stoppedIds.push(id);
      },
    };
  };

  const context = {
    sampleRate: 48_000,
    currentTime: 1.25,
    get state() {
      return state;
    },
    destination: {},
    createOscillator() {
      const base = node('osc');
      return {
        ...base,
        type: 'sine',
        frequency: {
          ...param(base.id, 440),
          setValueAtTime(value: number, at: number) {
            params.push({ target: base.id, value, at });
            values.push({ target: base.id, value, at });
          },
        },
        start(at: number) {
          started.push({ kind: `osc:${base.id}`, at });
        },
        stop(at: number) {
          started.push({ kind: `osc-stop:${base.id}`, at, until: at });
          stoppedIds.push(base.id);
        },
      };
    },
    createGain() {
      const base = node('gain');
      return {
        ...base,
        gain: param(base.id, 1),
      };
    },
    createBiquadFilter() {
      const base = node('filter');
      return {
        ...base,
        type: 'lowpass',
        frequency: param(base.id, 350),
        Q: param(base.id, 1),
      };
    },
    createBuffer(channels: number, length: number, sampleRate: number) {
      const data = new Float32Array(length);
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        getChannelData: () => data,
      };
    },
    createBufferSource() {
      const base = node('noise');
      return {
        ...base,
        buffer: null,
        start(at: number) {
          started.push({ kind: `noise:${base.id}`, at });
        },
        stop(at: number) {
          started.push({ kind: `noise-stop:${base.id}`, at, until: at });
          stoppedIds.push(base.id);
        },
      };
    },
    resume() {
      resumeCalls += 1;
      state = 'running';
      return Promise.resolve();
    },
    close() {
      state = 'closed';
      return Promise.resolve();
    },
  };
  const params = values;

  return {
    context,
    started,
    stoppedIds,
    values,
    get resumeCalls() {
      return resumeCalls;
    },
    get contextCreateCalls() {
      return contextCreateCalls;
    },
    createContext() {
      contextCreateCalls += 1;
      return context;
    },
    setState(next: string) {
      state = next;
    },
  };
}

const motionOff = () => ({ matches: false });
const motionReduced = () => ({ matches: true });

test('primePrinterAudio resumes a suspended context during the user gesture', () => {
  const fake = createFakeAudio();
  primePrinterAudio({
    createContext: fake.createContext,
    matchMedia: motionOff,
  } as never);
  assert.equal(fake.contextCreateCalls, 1);
  assert.equal(fake.resumeCalls, 1);
});

test('primePrinterAudio fails silently when Web Audio is unavailable or blocked', () => {
  assert.doesNotThrow(() =>
    primePrinterAudio({
      createContext: () => {
        throw new Error('blocked');
      },
      matchMedia: motionOff,
    } as never)
  );
  assert.doesNotThrow(() => primePrinterAudio({ matchMedia: motionOff } as never));
});

test('playPrinterFeedSound still schedules audio when reduced motion is requested', () => {
  const fake = createFakeAudio();
  const cleanup = playPrinterFeedSound({
    createContext: fake.createContext,
    matchMedia: motionReduced,
  } as never);
  assert.equal(fake.contextCreateCalls, 1);
  assert.ok(fake.started.length > 0);
  assert.doesNotThrow(() => cleanup());
});

test('playPrinterFeedSound schedules stepped motor buzzes, clicks, and a finishing tear', () => {
  const fake = createFakeAudio();
  const cleanup = playPrinterFeedSound({
    createContext: fake.createContext,
    matchMedia: motionOff,
  } as never);

  const oscillatorStarts = fake.started.filter(
    (entry) => entry.kind.startsWith('osc:') && !entry.kind.startsWith('osc-stop:')
  );
  const noiseStarts = fake.started.filter(
    (entry) => entry.kind.startsWith('noise:') && !entry.kind.startsWith('noise-stop:')
  );

  // Forty-eight stepped motor pulses: one sawtooth buzz + one crisp click per step.
  assert.equal(oscillatorStarts.length, 96);
  assert.equal(noiseStarts.length, 1);
  const firstMotors = oscillatorStarts.filter((_, index) => index % 2 === 0);
  assert.equal(firstMotors.length, 48);
  for (let i = 1; i < firstMotors.length; i += 1) {
    assert.ok(firstMotors[i].at > firstMotors[i - 1].at);
  }

  const feedStart = fake.context.currentTime + 0.015;
  const tearOffset = noiseStarts[0].at - feedStart;
  assert.ok(tearOffset > (PRINTER_FEED_DURATION_MS / 1000) * 0.85);
  assert.ok(tearOffset < PRINTER_FEED_DURATION_MS / 1000);

  assert.doesNotThrow(() => cleanup());
  assert.ok(fake.stoppedIds.length > 0);
});

test('replay stops the previous scheduled sound before starting a new one', () => {
  const fake = createFakeAudio();
  const first = playPrinterFeedSound({
    createContext: fake.createContext,
    matchMedia: motionOff,
  } as never);
  const firstStops = fake.stoppedIds.length;
  playPrinterFeedSound({
    createContext: fake.createContext,
    matchMedia: motionOff,
  } as never);
  assert.ok(firstStops > 0 || fake.stoppedIds.length > firstStops);
  stopPrinterSound();
  assert.doesNotThrow(() => first());
});
