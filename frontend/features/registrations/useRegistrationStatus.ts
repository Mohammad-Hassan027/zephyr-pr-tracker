"use client";

import { useEffect, useRef, useState } from "react";
import {
  exchangeRegistrationSession,
  getRegistrationStatus,
} from "@/lib/api/registrations";
import { resolveRegistrationToken } from "@/lib/registration-token";
import type { RegistrationStatus } from "@/lib/api/types";

type SSEState = "connecting" | "live" | "polling" | "settled";

export function useRegistrationStatus(id: string, initialToken?: string) {
  const [data, setData] = useState<RegistrationStatus | null>(null);
  const [error, setError] = useState("");
  const [sseState, setSseState] = useState<SSEState>("connecting");
  const activeRef = useRef(true);

  useEffect(() => {
    activeRef.current = true;
    const token = initialToken || resolveRegistrationToken(id) || "";
    let eventSource: EventSource | null = null;
    let fallbackPollTimer: ReturnType<typeof setTimeout> | null = null;
    let pollIntervalMs = 5000;

    async function startFallbackPolling() {
      if (!activeRef.current) return;
      setSseState("polling");
      try {
        const res = await getRegistrationStatus(id, token || undefined);
        if (!activeRef.current) return;
        setData(res);

        if (!["approved", "rejected", "cancelled"].includes(res.status)) {
          pollIntervalMs = Math.min(30000, Math.floor(pollIntervalMs * 1.3));
          fallbackPollTimer = setTimeout(startFallbackPolling, pollIntervalMs);
        } else {
          setSseState("settled");
        }
      } catch {
        if (!activeRef.current) return;
        setError("Registration not found");
        setSseState("settled");
      }
    }

    async function setupSSE() {
      // Exchange any long-lived token via header for a short-lived HttpOnly cookie
      // before opening EventSource so credentials never appear in SSE query strings.
      if (token) {
        try {
          await exchangeRegistrationSession(id, token);
        } catch (exchangeErr: any) {
          if (!activeRef.current) return;
          if (exchangeErr?.message === "Registration not found") {
            setError("Registration not found");
            setSseState("settled");
            return;
          }
          // For transient errors, continue to polling / existing session cookie
        }
      }

      if (!activeRef.current) return;

      if (typeof window === "undefined" || !window.EventSource) {
        startFallbackPolling();
        return;
      }

      try {
        const streamUrl = `/api/registrations/${encodeURIComponent(id)}/stream`;
        eventSource = new EventSource(streamUrl, { withCredentials: true });

        eventSource.onopen = () => {
          if (!activeRef.current) return;
          setSseState("live");
        };

        const handleStatusEvent = (event: MessageEvent) => {
          if (!activeRef.current) return;
          try {
            const payload: RegistrationStatus = JSON.parse(event.data);
            setData(payload);

            if (["approved", "rejected", "cancelled"].includes(payload.status)) {
              setSseState("settled");
              eventSource?.close();
            }
          } catch (parseErr) {
            console.error("Failed to parse status event", parseErr);
          }
        };

        eventSource.addEventListener("status", handleStatusEvent);
        eventSource.onmessage = handleStatusEvent;

        eventSource.addEventListener("error", (e: any) => {
          if (!activeRef.current) return;
          setSseState("polling");

          if (e.data) {
            try {
              const errPayload = JSON.parse(e.data);
              if (errPayload.error === "Registration not found") {
                setError("Registration not found");
                setSseState("settled");
                eventSource?.close();
                return;
              }
            } catch {}
          }

          eventSource?.close();
          startFallbackPolling();
        });
      } catch {
        startFallbackPolling();
      }
    }

    void setupSSE();

    return () => {
      activeRef.current = false;
      if (eventSource) {
        eventSource.close();
      }
      if (fallbackPollTimer) {
        clearTimeout(fallbackPollTimer);
      }
    };
  }, [id, initialToken]);

  const isLiveConnected = sseState === "live";

  return { data, error, isLiveConnected };
}
