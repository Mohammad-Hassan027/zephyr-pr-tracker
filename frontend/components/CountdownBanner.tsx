"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Clock } from "@/lib/icons";
import type { CountdownConfig } from "@/lib/site-content";

type TimeParts = {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
};

function computeRemaining(targetIso: string): TimeParts | null {
  if (!targetIso) return null;
  const targetMs = new Date(targetIso).getTime();
  if (!Number.isFinite(targetMs)) return null;
  const diff = targetMs - Date.now();
  if (diff <= 0) return null;

  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const minutes = Math.floor((diff / (1000 * 60)) % 60);
  const seconds = Math.floor((diff / 1000) % 60);
  return { days, hours, minutes, seconds };
}

export function CountdownBanner({ countdown }: { countdown: CountdownConfig }) {
  const [remaining, setRemaining] = useState<TimeParts | null>(null);

  useEffect(() => {
    if (!countdown.enabled || !countdown.targetIso) {
      setRemaining(null);
      return;
    }
    const update = () => setRemaining(computeRemaining(countdown.targetIso));
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [countdown.enabled, countdown.targetIso]);

  if (!countdown.enabled) return null;

  return (
    <section
      aria-label="Festival countdown"
      className="brutal-card bg-ink p-5 text-white sm:p-6"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-widest text-brand-300">
            <Clock size={14} aria-hidden="true" />
            <span>{countdown.label}</span>
          </div>
          {!remaining ? (
            <p className="text-sm font-medium text-zinc-200">
              {countdown.fallbackMessage}
            </p>
          ) : (
            <p className="text-xs text-zinc-300">
              Counting down to official schedule milestone.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {remaining && (
            <div
              className="grid grid-cols-4 gap-2"
              aria-live="off"
              aria-label="Time remaining"
            >
              {[
                { label: "Days", value: remaining.days },
                { label: "Hrs", value: remaining.hours },
                { label: "Min", value: remaining.minutes },
                { label: "Sec", value: remaining.seconds },
              ].map((unit) => (
                <div
                  key={unit.label}
                  className="min-w-[3.5rem] rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-center"
                >
                  <div className="font-mono text-lg font-extrabold leading-none text-white sm:text-xl">
                    {String(unit.value).padStart(2, "0")}
                  </div>
                  <div className="mt-1 font-mono text-[9px] font-semibold uppercase tracking-widest text-zinc-400">
                    {unit.label}
                  </div>
                </div>
              ))}
            </div>
          )}

          {countdown.ctaLabel && countdown.ctaHref && (
            <Link
              href={countdown.ctaHref}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border-2 border-white bg-accent px-4 py-2 text-xs font-bold text-white transition hover:bg-accentHover focus:outline-none focus:ring-2 focus:ring-white/40"
            >
              <span>{countdown.ctaLabel}</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
