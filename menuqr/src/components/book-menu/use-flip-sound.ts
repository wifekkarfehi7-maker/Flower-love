"use client";

import * as React from "react";

const SOUND_KEY = "menuqr-book-sound";

/**
 * A page-turn sound, off by default and remembered per phone.
 *
 * Synthesised rather than fetched, like the dashboard's order chime: a short
 * burst of noise through a falling band-pass filter reads as paper, costs no
 * download, and cannot 404 on a café's wifi. Browsers only allow audio after
 * a gesture; every call to `play` comes from one (a tap, a swipe, a key).
 */
export function useFlipSound() {
  const [on, setOnState] = React.useState(false);
  const onRef = React.useRef(false);
  const contextRef = React.useRef<AudioContext | null>(null);
  const noiseRef = React.useRef<AudioBuffer | null>(null);

  React.useEffect(() => {
    try {
      const stored = window.localStorage.getItem(SOUND_KEY) === "on";
      onRef.current = stored;
      setOnState(stored);
    } catch {
      // Storage refused: the sound simply starts off.
    }
  }, []);

  const ensureContext = React.useCallback(() => {
    try {
      const context = contextRef.current ?? new AudioContext();
      contextRef.current = context;
      if (context.state === "suspended") void context.resume();
      if (!noiseRef.current) {
        const length = Math.floor(context.sampleRate * 0.5);
        const buffer = context.createBuffer(1, length, context.sampleRate);
        const data = buffer.getChannelData(0);
        for (let index = 0; index < length; index++) data[index] = Math.random() * 2 - 1;
        noiseRef.current = buffer;
      }
      return context;
    } catch {
      return null;
    }
  }, []);

  const play = React.useCallback(() => {
    if (!onRef.current) return;
    const context = ensureContext();
    const noise = noiseRef.current;
    if (!context || !noise) return;

    const now = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = noise;
    source.playbackRate.value = 0.9 + Math.random() * 0.2;

    const band = context.createBiquadFilter();
    band.type = "bandpass";
    band.Q.value = 0.7;
    band.frequency.setValueAtTime(2600, now);
    band.frequency.exponentialRampToValueAtTime(650, now + 0.36);

    const high = context.createBiquadFilter();
    high.type = "highpass";
    high.frequency.value = 280;

    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.2, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.06, now + 0.2);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

    source.connect(band).connect(high).connect(gain).connect(context.destination);
    source.start(now);
    source.stop(now + 0.45);
  }, [ensureContext]);

  const setOn = React.useCallback(
    (value: boolean) => {
      onRef.current = value;
      setOnState(value);
      try {
        window.localStorage.setItem(SOUND_KEY, value ? "on" : "off");
      } catch {
        // as above
      }
      // Switching it on is itself a tap: the moment to unlock audio, and a
      // sample of what it will sound like.
      if (value) play();
    },
    [play]
  );

  return { on, setOn, play };
}
