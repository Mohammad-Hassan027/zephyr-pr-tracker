"use client";

import { useId, useRef, useState } from "react";

type ImageAssetType = "event-banner" | "sponsor-logo" | "club-logo";

interface CloudinaryImageFieldProps {
  assetType: ImageAssetType;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  previewAlt?: string;
  showPreview?: boolean;
}

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function CloudinaryImageField({
  assetType,
  label,
  value,
  onChange,
  placeholder = "https://… (optional)",
  previewAlt = "Image preview",
  showPreview = false,
}: CloudinaryImageFieldProps) {
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  async function uploadImage(file: File) {
    setError("");
    if (!ALLOWED_TYPES.has(file.type)) {
      setError("Choose a PNG, JPG, or WebP image.");
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      setError("Choose an image that is 5 MB or smaller.");
      return;
    }

    setUploading(true);
    try {
      const signResponse = await fetch("/api/media/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assetType }),
      });
      const signData = await signResponse.json().catch(() => null);
      if (!signResponse.ok) {
        throw new Error(signData?.error || "Could not prepare the image upload.");
      }

      const uploadBody = new FormData();
      uploadBody.append("file", file);
      uploadBody.append("api_key", signData.apiKey);
      uploadBody.append("timestamp", String(signData.timestamp));
      uploadBody.append("folder", signData.folder);
      if (signData.uploadPreset) {
        uploadBody.append("upload_preset", signData.uploadPreset);
      }
      uploadBody.append("signature", signData.signature);

      const uploadResponse = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(signData.cloudName)}/image/upload`,
        { method: "POST", body: uploadBody },
      );
      const uploadData = await uploadResponse.json().catch(() => null);
      if (!uploadResponse.ok || !uploadData?.secure_url) {
        throw new Error(
          uploadData?.error?.message || "Cloudinary could not upload this image.",
        );
      }
      onChange(uploadData.secure_url);
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "Image upload failed. Try again.",
      );
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <div className="min-w-0 space-y-1">
      <label
        htmlFor={inputId}
        className="block text-[11px] font-semibold text-zinc-600"
      >
        {label}
      </label>
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
        <input
          id={inputId}
          type="url"
          value={value}
          placeholder={placeholder}
          onChange={(event) => {
            setError("");
            onChange(event.target.value);
          }}
          className="field-input min-w-0 flex-1 text-xs"
          aria-label={label}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void uploadImage(file);
          }}
        />
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-lg border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:cursor-wait disabled:opacity-60"
        >
          {uploading ? "Uploading…" : "Upload image"}
        </button>
      </div>
      <p className="text-[10px] text-zinc-500">PNG, JPG, or WebP · up to 5 MB</p>
      {error && (
        <p role="alert" className="text-[11px] text-rose-700">
          {error}
        </p>
      )}
      {showPreview && value.trim() && (
        <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white p-2">
          <img
            src={value}
            alt={previewAlt}
            className="max-h-32 w-full rounded object-contain"
          />
        </div>
      )}
    </div>
  );
}
