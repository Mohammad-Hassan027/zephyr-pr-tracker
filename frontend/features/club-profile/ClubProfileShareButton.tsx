"use client";

import { useState } from "react";
import { Check, Share2 } from "@/lib/icons";

interface ClubProfileShareButtonProps {
  clubName: string;
  clubSlug: string;
}

export function ClubProfileShareButton({
  clubName,
  clubSlug,
}: ClubProfileShareButtonProps) {
  const [copied, setCopied] = useState(false);

  async function handleShare() {
    if (typeof window === "undefined") return;
    const shareUrl = `${window.location.origin}/clubs/${encodeURIComponent(clubSlug)}`;

    try {
      if (navigator.share) {
        await navigator.share({
          title: clubName,
          text: `Explore events and details for ${clubName}`,
          url: shareUrl,
        });
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleShare()}
      className="btn-secondary w-full py-2 text-xs"
      aria-label={`Share ${clubName} profile link`}
    >
      {copied ? (
        <>
          <Check size={13} className="text-emerald-600" aria-hidden="true" />
          <span>Profile Link Copied</span>
        </>
      ) : (
        <>
          <Share2 size={13} aria-hidden="true" />
          <span>Share Chapter Profile</span>
        </>
      )}
    </button>
  );
}
