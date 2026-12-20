import React from "react";

interface BrandMarkProps {
  year?: number;
  logoAssetUrl?: string;
  logoAlt?: string;
  compact?: boolean;
}

export function BrandMark({
  year = 2027,
  logoAssetUrl = "",
  logoAlt = "Zephyr Logo",
  compact = false,
}: BrandMarkProps) {
  if (logoAssetUrl) {
    return (
      <span className="inline-flex items-center gap-2.5">
        <img
          src={logoAssetUrl}
          alt={logoAlt}
          className={compact ? "h-8 w-auto object-contain" : "h-12 w-auto object-contain"}
        />
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-2.5">
      <span
        aria-hidden="true"
        className={`inline-flex shrink-0 items-center justify-center rounded-lg border-2 border-ink bg-accent font-display font-extrabold text-white shadow-brutal-sm transition group-hover:-translate-y-0.5 ${
          compact ? "h-8 w-8 text-sm" : "h-11 w-11 text-lg"
        }`}
      >
        Z
      </span>
      <span className="flex min-w-0 flex-col leading-none">
        <span
          className={`font-display font-extrabold uppercase tracking-tight text-ink ${
            compact ? "text-sm" : "text-lg"
          }`}
        >
          ZEPHYR
        </span>
        <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-zinc-600">
          {year} · TCET
        </span>
      </span>
    </span>
  );
}
