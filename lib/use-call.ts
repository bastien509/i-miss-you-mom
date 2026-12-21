"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { about, api } from "./api";

export type CallStatus = "idle" | "connecting" | "live" | "ended";
interface Live {
  status: "waiting" | "live" | "ended";
  speaking: "her" | "you" | "nobody";
  caption: string;
  outcome?: string;
}
interface TwilioCall {
  disconnect(): void;
  mute(on: boolean): void;
  sendDigits(d: string): void;
  on(event: string, fn: (e?: { message?: string; code?: number }) => void): void;
}

const privateId = (key: string) => {
  const make = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  try {
    const old = localStorage.getItem(key);
    if (old) return old;
    const id = make();
    localStorage.setItem(key, id);
    return id;
  } catch {
    return make();
  }
};

export type Call = ReturnType<typeof useCall>;
/** A call from this page, carried by the Twilio Voice SDK. */
export function useCall(memorial: string, as?: "judge") {
  const [status, setStatus] = useState<CallStatus>("idle");
  const [live, setLive] = useState<Live | null>(null);
  const [error, setError] = useState("");
  const [muted, setMuted] = useState(false);
  const call = useRef<TwilioCall | null>(null);
  const cleanup = useRef<() => void>(() => {});

  useEffect(() => () => cleanup.current(), []);

  const start = useCallback(async () => {
    setError("");
    setLive(null);
    setMuted(false);
    setStatus("connecting");
    try {
      // Ask for the microphone first, so a "no" is explained before any call is placed.
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => {
        throw new Error("To talk with her, this page needs your microphone. Allow it in your browser, then try again.");
      });
      mic.getTracks().forEach((t) => t.stop());
      const [{ Device }, { token, pass }] = await Promise.all([import("@twilio/voice-sdk"), api<{ token: string; pass: string | null }>(about({ id: memorial, as }, "token"), { method: "POST" })]);
      const room = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
      const device = new Device(token);
      const events = new EventSource(`/api/live/${room}`);
      events.onmessage = (e) => setLive(JSON.parse(e.data as string) as Live);
      cleanup.current = () => {
        events.close();
        device.destroy();
        call.current = null;
        cleanup.current = () => {};
      };
      const c = (await device.connect({ params: { room, visitor: privateId("mom-visitor"), ...(pass ? { pass } : {}) } })) as unknown as TwilioCall;
      call.current = c;
      c.on("accept", () => setStatus("live"));
      c.on("disconnect", () => {
        setStatus("ended");
        // Leaves a moment for the last word of how the call ended.
        setTimeout(() => cleanup.current(), 600);
      });
      c.on("error", (e) => {
        setError(e?.code === 31401 ? "This page needs your microphone to talk with her." : "The call dropped. Please try again.");
        setStatus("ended");
        cleanup.current();
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The call didn't start. Please try again.");
      setStatus("idle");
      cleanup.current();
    }
  }, [memorial, as]);

  return {
    status, live, error, muted, start,
    hangUp: () => call.current?.disconnect(),
    press: (d: string) => call.current?.sendDigits(d),
    mute: () => {
      call.current?.mute(!muted);
      setMuted(!muted);
    },
  };
}
