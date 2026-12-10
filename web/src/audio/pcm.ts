/** Float [-1, 1] -> Int16, clamped. */
export function floatToInt16(f: Float32Array): Int16Array {
  const out = new Int16Array(f.length);
  for (let i = 0; i < f.length; i++) {
    const s = Math.max(-1, Math.min(1, f[i]!));
    out[i] = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
  }
  return out;
}

/** Live socket frame: [channel byte: 0 = me, 1 = them] + Int16 PCM at 16 kHz. */
export function packFrame(channel: 0 | 1, pcm: Int16Array): ArrayBuffer {
  const buf = new Uint8Array(1 + pcm.byteLength);
  buf[0] = channel;
  buf.set(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength), 1);
  return buf.buffer;
}
