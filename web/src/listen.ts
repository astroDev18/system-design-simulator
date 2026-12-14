import { useCallback, useEffect, useRef, useState } from "react";
import { packFrame } from "./audio/pcm";
import { startCapture, type Capture } from "./audio/capture";
import { HOSTED } from "./api";

export type Who = "me" | "them";
export interface Heard {
  who: Who;
  text: string;
  /** Seconds since listening started. */
  t: number;
}

/**
 * Stream your mic to the server's local speech-to-text and get transcript lines back. `muteMe` drops mic audio, e.g. while the
 * app's own voice is speaking, so it isn't transcribed as you.
 */
export function useListen(onLine: (h: Heard) => void) {
  const [state, setState] = useState<"off" | "starting" | "loading-model" | "on">("off");
  const [error, setError] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState<Record<Who, boolean>>({ me: false, them: false });
  const ws = useRef<WebSocket | null>(null);
  const cap = useRef<Capture | null>(null);
  const muteMe = useRef(false);
  const lineCb = useRef(onLine);
  lineCb.current = onLine;

  const stop = useCallback(() => {
    cap.current?.stop();
    cap.current = null;
    ws.current?.close();
    ws.current = null;
    setState("off");
    setSpeaking({ me: false, them: false });
  }, []);

  const start = useCallback(async () => {
    setError(null);
    if (HOSTED) return setError("Voice answers need the app running on your own machine, since speech is transcribed locally. Type instead.");
    setState("starting");
    try {
      const sock = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/listen`);
      sock.binaryType = "arraybuffer";
      ws.current = sock;
      sock.onmessage = (e) => {
        const m = JSON.parse(String(e.data));
        if (m.type === "ready") setState((s) => (s === "starting" ? "loading-model" : s));
        else if (m.type === "stt-ready") setState("on");
        else if (m.type === "line") lineCb.current({ who: m.who, text: m.text, t: m.t });
        else if (m.type === "speaking") setSpeaking((s) => ({ ...s, [m.who]: m.on }));
        else if (m.type === "error") setError(m.message);
      };
      sock.onclose = () => { if (ws.current === sock) stop(); };
      await new Promise<void>((ok, fail) => {
        sock.onopen = () => ok();
        sock.onerror = () => fail(new Error("Can't reach the local server. Is npm run dev running?"));
      });
      cap.current = await startCapture({
        onFrame: (channel, pcm) => {
          if (muteMe.current) return;
          if (sock.readyState === sock.OPEN) sock.send(packFrame(channel, pcm));
        },
      });
    } catch (e) {
      setError((e as Error).message);
      stop();
    }
  }, [stop]);

  useEffect(() => stop, [stop]);
  return { state, error, speaking, start, stop, muteMe };
}
