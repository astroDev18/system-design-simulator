import { useCallback, useEffect, useRef, useState } from "react";

/** A natural-sounding English voice if the browser has one. */
function pickVoice(): SpeechSynthesisVoice | undefined {
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
  const prefer = ["Samantha", "Ava", "Allison", "Google US English", "Microsoft Aria", "Daniel"];
  for (const name of prefer) {
    const v = voices.find((x) => x.name.includes(name));
    if (v) return v;
  }
  return voices.find((v) => v.localService) ?? voices[0];
}

/** Read text aloud with the browser's built-in speech. */
export function useSpeech() {
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  const [speaking, setSpeaking] = useState(false);
  const [rate, setRate] = useState(() => Number(localStorage.getItem("sds.rate") ?? 1.05));
  // The utterance that's playing now. Cancelling one can fire its end event late, so only the current one may call done.
  const current = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => localStorage.setItem("sds.rate", String(rate)), [rate]);
  useEffect(() => () => { if (supported) speechSynthesis.cancel(); }, [supported]);

  const stop = useCallback(() => {
    current.current = null;
    if (supported) speechSynthesis.cancel();
    setSpeaking(false);
  }, [supported]);

  const speak = useCallback(
    (text: string, done?: () => void) => {
      if (!supported) { done?.(); return; }
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const v = pickVoice();
      if (v) u.voice = v;
      u.rate = rate;
      current.current = u;
      // An error (blocked, no voice) still counts as finished, so a hands-free run doesn't stall.
      const finish = () => {
        if (current.current !== u) return;
        current.current = null;
        setSpeaking(false);
        done?.();
      };
      u.onend = finish;
      u.onerror = finish;
      setSpeaking(true);
      speechSynthesis.speak(u);
    },
    [supported, rate],
  );

  return { supported, speaking, speak, stop, rate, setRate };
}

/** iPad Safari only speaks after a tap has spoken once: call this from the tap that starts a session. */
export function unlockSpeech() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  speechSynthesis.speak(new SpeechSynthesisUtterance(""));
}
