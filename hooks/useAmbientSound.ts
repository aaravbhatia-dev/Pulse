'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { STORAGE_KEYS } from '@/lib/constants';

// ─────────────────────────────────────────────────────────────────────────────
// Procedural ambient soundboard built on the Web Audio API.
// Everything is synthesised in real time: no audio files are shipped.
//   brown → integrated white noise (random walk), gently low-passed
//   rain  → band-limited noise bed with a slow swell + scheduled droplets
//   drone → stacked low sines (55/110/165 Hz) with a 4 Hz binaural pair,
//           a breathing filter sweep and a soft noise floor
// ─────────────────────────────────────────────────────────────────────────────

export type AmbientKind = 'brown' | 'rain' | 'drone';

interface Voice {
  output: GainNode;
  stop(at: number): void;
}

type AudioContextCtor = typeof AudioContext;

let sharedContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedContext && sharedContext.state !== 'closed') return sharedContext;
  const Ctor: AudioContextCtor | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
  if (!Ctor) return null;
  sharedContext = new Ctor();
  return sharedContext;
}

/** Call from a click handler so iOS Safari unlocks audio for later chimes. */
export function primeAudio(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => undefined);
}

/** Loopable noise buffer with an equal-power crossfade at the seam (no clicks). */
function noiseBuffer(ctx: AudioContext, seconds: number, color: 'white' | 'brown'): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(seconds * rate));
  const fade = Math.min(Math.floor(rate * 0.4), Math.floor(length / 2));
  const buffer = ctx.createBuffer(2, length, rate);
  for (let channel = 0; channel < 2; channel += 1) {
    const raw = new Float32Array(length + fade);
    let last = 0;
    for (let i = 0; i < raw.length; i += 1) {
      const white = Math.random() * 2 - 1;
      if (color === 'brown') {
        last = (last + 0.02 * white) / 1.02;
        raw[i] = last * 3.5;
      } else {
        raw[i] = white;
      }
    }
    const out = buffer.getChannelData(channel);
    for (let i = 0; i < length; i += 1) {
      if (i < fade) {
        const t = (i / fade) * (Math.PI / 2);
        out[i] = raw[i] * Math.sin(t) + raw[length + i] * Math.cos(t);
      } else {
        out[i] = raw[i];
      }
    }
  }
  return buffer;
}

function shortNoise(ctx: AudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(seconds * ctx.sampleRate);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function panner(ctx: AudioContext, pan: number): AudioNode {
  if (typeof ctx.createStereoPanner === 'function') {
    const node = ctx.createStereoPanner();
    node.pan.value = pan;
    return node;
  }
  return ctx.createGain();
}

function buildBrown(ctx: AudioContext): Voice {
  const output = ctx.createGain();
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(ctx, 8, 'brown');
  source.loop = true;
  const lowpass = ctx.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = 900;
  const trim = ctx.createGain();
  trim.gain.value = 0.85;
  source.connect(lowpass).connect(trim).connect(output);
  source.start();
  return { output, stop: (at) => source.stop(at) };
}

function buildRain(ctx: AudioContext): Voice {
  const output = ctx.createGain();

  const bed = ctx.createBufferSource();
  bed.buffer = noiseBuffer(ctx, 6, 'white');
  bed.loop = true;
  const highpass = ctx.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 450;
  const lowpass = ctx.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = 5200;
  const bedGain = ctx.createGain();
  bedGain.gain.value = 0.2;
  bed.connect(highpass).connect(lowpass).connect(bedGain).connect(output);

  const swell = ctx.createOscillator();
  swell.frequency.value = 0.13;
  const swellDepth = ctx.createGain();
  swellDepth.gain.value = 0.06;
  swell.connect(swellDepth).connect(bedGain.gain);

  const dropBuffer = shortNoise(ctx, 0.3);
  const scheduleDrops = () => {
    const now = ctx.currentTime;
    for (let i = 0; i < 6; i += 1) {
      const t = now + Math.random() * 0.25;
      const drop = ctx.createBufferSource();
      drop.buffer = dropBuffer;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 1800 + Math.random() * 4200;
      band.Q.value = 6 + Math.random() * 6;
      const env = ctx.createGain();
      const peak = 0.04 + Math.random() * 0.12;
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(peak, t + 0.002);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.03 + Math.random() * 0.06);
      drop.connect(band).connect(env).connect(output);
      drop.start(t, Math.random() * 0.2, 0.1);
    }
  };
  const timer = window.setInterval(scheduleDrops, 250);

  bed.start();
  swell.start();
  return {
    output,
    stop: (at) => {
      window.clearInterval(timer);
      bed.stop(at);
      swell.stop(at);
    },
  };
}

function buildDrone(ctx: AudioContext): Voice {
  const output = ctx.createGain();
  const body = ctx.createGain();
  body.gain.value = 0.42;
  const lowpass = ctx.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = 650;
  lowpass.Q.value = 0.7;
  lowpass.connect(body).connect(output);

  const partials: { frequency: number; type: OscillatorType; gain: number; pan: number }[] = [
    { frequency: 55, type: 'sine', gain: 0.5, pan: 0 },
    { frequency: 110, type: 'sine', gain: 0.3, pan: -0.65 },
    { frequency: 114, type: 'sine', gain: 0.3, pan: 0.65 }, // 4 Hz binaural beat with the 110 Hz voice
    { frequency: 165, type: 'triangle', gain: 0.07, pan: -0.2 },
    { frequency: 220.5, type: 'sine', gain: 0.045, pan: 0.25 },
  ];
  const oscillators = partials.map((partial) => {
    const osc = ctx.createOscillator();
    osc.type = partial.type;
    osc.frequency.value = partial.frequency;
    const gain = ctx.createGain();
    gain.gain.value = partial.gain;
    osc.connect(gain).connect(panner(ctx, partial.pan)).connect(lowpass);
    osc.start();
    return osc;
  });

  const sweep = ctx.createOscillator();
  sweep.frequency.value = 0.05;
  const sweepDepth = ctx.createGain();
  sweepDepth.gain.value = 220;
  sweep.connect(sweepDepth).connect(lowpass.frequency);

  const breathe = ctx.createOscillator();
  breathe.frequency.value = 0.08;
  const breatheDepth = ctx.createGain();
  breatheDepth.gain.value = 0.1;
  breathe.connect(breatheDepth).connect(body.gain);

  const floor = ctx.createBufferSource();
  floor.buffer = noiseBuffer(ctx, 6, 'brown');
  floor.loop = true;
  const floorFilter = ctx.createBiquadFilter();
  floorFilter.type = 'lowpass';
  floorFilter.frequency.value = 320;
  const floorGain = ctx.createGain();
  floorGain.gain.value = 0.12;
  floor.connect(floorFilter).connect(floorGain).connect(output);

  sweep.start();
  breathe.start();
  floor.start();
  return {
    output,
    stop: (at) => {
      oscillators.forEach((osc) => osc.stop(at));
      sweep.stop(at);
      breathe.stop(at);
      floor.stop(at);
    },
  };
}

const BUILDERS: Record<AmbientKind, (ctx: AudioContext) => Voice> = {
  brown: buildBrown,
  rain: buildRain,
  drone: buildDrone,
};

/** Soft two-tone bell used when a focus timer completes. */
export function playChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  [
    { f: 784, at: 0 },
    { f: 1046.5, at: 0.18 },
  ].forEach(({ f, at }) => {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = f;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now + at);
    env.gain.exponentialRampToValueAtTime(0.25, now + at + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, now + at + 1.6);
    osc.connect(env).connect(ctx.destination);
    osc.start(now + at);
    osc.stop(now + at + 1.7);
  });
}

/** Soft two-note descending alert: Focus Lock was broken. */
export function playAlert(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);
  const now = ctx.currentTime;
  [
    { f: 659.25, at: 0 },
    { f: 440, at: 0.16 },
  ].forEach(({ f, at }) => {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = f;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now + at);
    env.gain.exponentialRampToValueAtTime(0.18, now + at + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.42);
    osc.connect(env).connect(ctx.destination);
    osc.start(now + at);
    osc.stop(now + at + 0.45);
  });
}

export interface AmbientSound {
  kind: AmbientKind | null;
  volume: number;
  supported: boolean;
  play(kind: AmbientKind): void;
  stop(): void;
  toggle(kind: AmbientKind): void;
  setVolume(volume: number): void;
}

export function useAmbientSound(): AmbientSound {
  const [kind, setKind] = useState<AmbientKind | null>(null);
  const [volume, setVolumeState] = useState(0.6);
  const [supported, setSupported] = useState(true);
  const masterRef = useRef<GainNode | null>(null);
  const voiceRef = useRef<Voice | null>(null);
  const kindRef = useRef<AmbientKind | null>(null);
  const volumeRef = useRef(0.6);

  useEffect(() => {
    setSupported(Boolean(window.AudioContext ?? (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext));
    try {
      const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.sound) ?? 'null') as { volume?: number } | null;
      if (saved && typeof saved.volume === 'number') {
        volumeRef.current = saved.volume;
        setVolumeState(saved.volume);
      }
    } catch {
      // ignore malformed preference
    }
  }, []);

  const ensureMaster = useCallback((): { ctx: AudioContext; master: GainNode } | null => {
    const ctx = getAudioContext();
    if (!ctx) return null;
    if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);
    if (!masterRef.current) {
      const master = ctx.createGain();
      master.gain.value = volumeRef.current ** 2 * 0.9;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.ratio.value = 6;
      master.connect(limiter).connect(ctx.destination);
      masterRef.current = master;
    }
    return { ctx, master: masterRef.current };
  }, []);

  const fadeOutCurrent = useCallback((ctx: AudioContext) => {
    const voice = voiceRef.current;
    if (!voice) return;
    const now = ctx.currentTime;
    voice.output.gain.cancelScheduledValues(now);
    voice.output.gain.setValueAtTime(voice.output.gain.value, now);
    voice.output.gain.linearRampToValueAtTime(0, now + 0.6);
    voice.stop(now + 0.7);
    window.setTimeout(() => voice.output.disconnect(), 800);
    voiceRef.current = null;
  }, []);

  const play = useCallback(
    (next: AmbientKind) => {
      const audio = ensureMaster();
      if (!audio) return;
      const { ctx, master } = audio;
      fadeOutCurrent(ctx);
      const voice = BUILDERS[next](ctx);
      voice.output.gain.setValueAtTime(0, ctx.currentTime);
      voice.output.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.2);
      voice.output.connect(master);
      voiceRef.current = voice;
      kindRef.current = next;
      setKind(next);
    },
    [ensureMaster, fadeOutCurrent],
  );

  const stop = useCallback(() => {
    const ctx = getAudioContext();
    if (ctx) fadeOutCurrent(ctx);
    kindRef.current = null;
    setKind(null);
  }, [fadeOutCurrent]);

  const toggle = useCallback(
    (next: AmbientKind) => {
      if (kindRef.current === next) stop();
      else play(next);
    },
    [play, stop],
  );

  const setVolume = useCallback((value: number) => {
    const clamped = Math.min(1, Math.max(0, value));
    volumeRef.current = clamped;
    setVolumeState(clamped);
    const ctx = getAudioContext();
    if (ctx && masterRef.current) masterRef.current.gain.setTargetAtTime(clamped ** 2 * 0.9, ctx.currentTime, 0.05);
    try {
      window.localStorage.setItem(STORAGE_KEYS.sound, JSON.stringify({ volume: clamped }));
    } catch {
      // ignore
    }
  }, []);

  useEffect(
    () => () => {
      const ctx = getAudioContext();
      if (ctx && voiceRef.current) {
        voiceRef.current.stop(ctx.currentTime);
        voiceRef.current.output.disconnect();
        voiceRef.current = null;
      }
    },
    [],
  );

  return { kind, volume, supported, play, stop, toggle, setVolume };
}
