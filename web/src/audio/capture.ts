import { floatToInt16 } from "./pcm";

export interface Capture {
  /** Stops all tracks and the audio graph. */
  stop(): void;
  hasMic: boolean;
}

/** Captures your microphone as a 16 kHz stream (channel 0) for local speech-to-text. */
export async function startCapture(o: { onFrame: (channel: 0, pcm: Int16Array) => void }): Promise<Capture> {
  const micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });

  // The browser resamples every source to the context rate: 16 kHz is what the server wants.
  const ctx = new AudioContext({ sampleRate: 16000 });
  await ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}pcm-worklet.js`);
  const src = ctx.createMediaStreamSource(micStream);
  const node = new AudioWorkletNode(ctx, "pcm-worklet");
  node.port.onmessage = (e: MessageEvent<Float32Array>) => o.onFrame(0, floatToInt16(e.data));
  src.connect(node);

  return {
    hasMic: true,
    stop() {
      micStream.getTracks().forEach((t) => t.stop());
      void ctx.close();
    },
  };
}
