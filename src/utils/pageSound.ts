let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {
      // Ignore autoplay blocks before first explicit user gesture
    });
  }
  return audioCtx;
}

/**
 * Synthesizes a soft, tactile paper-turn rustle using filtered noise.
 */
export function playPageTurnSound(isHardCover = false): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const duration = isHardCover ? 0.28 : 0.22;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    // Generate gently shaped pink-ish noise
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.14) * 0.6;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = isHardCover ? 1.1 : 1.6;
    filter.frequency.setValueAtTime(isHardCover ? 650 : 950, now);
    filter.frequency.exponentialRampToValueAtTime(isHardCover ? 1400 : 2500, now + 0.07);
    filter.frequency.exponentialRampToValueAtTime(520, now + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(isHardCover ? 0.26 : 0.19, now + 0.022);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + duration);

    // Subtle soft cover settle thud for hardcovers
    if (isHardCover) {
      const osc = ctx.createOscillator();
      const thudGain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(115, now + 0.14);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.26);

      thudGain.gain.setValueAtTime(0.001, now + 0.14);
      thudGain.gain.linearRampToValueAtTime(0.08, now + 0.16);
      thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);

      osc.connect(thudGain);
      thudGain.connect(ctx.destination);
      osc.start(now + 0.14);
      osc.stop(now + 0.28);
    }
  } catch {
    // Web Audio failure should never interrupt reading
  }
}
