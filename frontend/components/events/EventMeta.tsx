import { Globe, MapPin, Tag } from "@/lib/icons";
import type {
  EventCategoryOption,
  EventFormatOption,
  EventTypeOption,
} from "@/lib/events-directory";

interface EventMetaProps {
  eventType?: EventTypeOption | null;
  category?: EventCategoryOption | null;
  format: EventFormatOption | null;
  isFree?: boolean;
  showFreeBadge?: boolean;
}

export function EventMeta({
  eventType,
  category,
  format,
  isFree = false,
  showFreeBadge = false,
}: EventMetaProps) {
  const showFree = Boolean(showFreeBadge && isFree);
  if (!eventType && !category && !format && !showFree) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {eventType && (
        <span className="inline-flex items-center gap-1 rounded-md border border-zinc-200/90 bg-zinc-100/75 px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-700">
          <Tag
            size={10}
            className="shrink-0 text-zinc-500"
            aria-hidden="true"
          />
          <span>{eventType}</span>
        </span>
      )}

      {category && (
        <span className="inline-flex items-center rounded-md border border-zinc-200/80 bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-600">
          {category}
        </span>
      )}

      {format && (
        <span
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${
            format === "Online"
              ? "border-sky-200/80 bg-sky-50/70 text-sky-800"
              : "border-zinc-200/80 bg-zinc-50 text-zinc-700"
          }`}
        >
          {format === "Online" ? (
            <Globe size={10} className="shrink-0" aria-hidden="true" />
          ) : (
            <MapPin size={10} className="shrink-0" aria-hidden="true" />
          )}
          <span>{format}</span>
        </span>
      )}

      {showFreeBadge && isFree && (
        <span className="inline-flex items-center rounded-md border border-emerald-200/80 bg-emerald-50/80 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
          Free
        </span>
      )}
    </div>
  );
}
