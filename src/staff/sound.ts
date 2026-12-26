let audio: AudioContext | undefined;

/** Browsers stay silent until someone has touched the page once. */
export const canRing = () => audio?.state === "running";

export async function allowSound(): Promise<boolean> {
  audio ??= new AudioContext();
  await Promise.race([audio.resume(), new Promise((done) => setTimeout(done, 300))]).catch(() => undefined);
  return canRing();
}

/** Two notes like a counter bell: clear over the noise of a restaurant, and over in a second. */
export function ring() {
  if (!audio || !canRing()) return;
  const start = audio.currentTime + 0.02;
  [880, 1174.7].forEach((pitch, index) => {
    const at = start + index * 0.18;
    for (const [multiple, loudness] of [[1, 0.5], [2.76, 0.12]] as const) {
      const [tone, volume] = [audio!.createOscillator(), audio!.createGain()];
      tone.frequency.value = pitch * multiple;
      volume.gain.setValueAtTime(0, at);
      volume.gain.linearRampToValueAtTime(loudness, at + 0.01);
      volume.gain.exponentialRampToValueAtTime(0.001, at + 0.9);
      tone.connect(volume).connect(audio!.destination);
      tone.start(at);
      tone.stop(at + 1);
    }
  });
}
