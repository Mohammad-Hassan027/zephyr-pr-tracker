"use client";

import { useRef, useState } from "react";
import {
  EVENT_CATEGORIES,
  EVENT_TYPES,
  toDiscoveryEvent,
} from "@/lib/events-directory";
import {
  formStateToPayload,
  slugifyEventName,
  validateEventFormInput,
} from "@/lib/admin-event-form";
import type { EventFormState, EventFormStatus } from "@/lib/admin-event-form";
import type { ClubInfo, EventItem } from "../admin-dashboard.types";
import { EventCard } from "../../events-directory/EventCard";

type EventFormField = keyof EventFormState;
type EventFormSection =
  | "essentials"
  | "discovery"
  | "pricing"
  | "details"
  | "preview";

interface EventFormBodyProps {
  form: EventFormState;
  onChange: (form: EventFormState) => void;
  mode: "create" | "edit";
  club: ClubInfo | null;
  existingEvents: EventItem[];
  eventId?: string;
  showValidationErrors?: boolean;
  validationStatus?: EventFormStatus;
  waitlistWarning?: string | null;
}

const SECTIONS: {
  id: EventFormSection;
  label: string;
  fields: EventFormField[];
}[] = [
  {
    id: "essentials",
    label: "Essentials & Schedule",
    fields: ["name", "slug", "date", "registrationOpensAt", "registrationDeadline"],
  },
  {
    id: "discovery",
    label: "Discovery & Format",
    fields: ["eventType", "category", "format"],
  },
  { id: "pricing", label: "Pricing & Capacity", fields: ["fee", "capacity"] },
  { id: "details", label: "Details & Rewards", fields: [] },
  { id: "preview", label: "Preview", fields: [] },
];

export function EventFormBody({
  form,
  onChange,
  mode,
  club,
  existingEvents,
  eventId,
  showValidationErrors = false,
  validationStatus,
  waitlistWarning = null,
}: EventFormBodyProps) {
  const [activeSection, setActiveSection] =
    useState<EventFormSection>("essentials");
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const idPrefix = `event-${mode}`;
  const validation = validateEventFormInput(
    { ...form, status: validationStatus ?? form.status },
    {
      existingEvents,
      currentEventId: eventId,
    },
  );
  const update = (field: EventFormField, value: string | boolean) =>
    onChange({ ...form, [field]: value } as EventFormState);
  const fieldError = (field: EventFormField) =>
    showValidationErrors || Boolean(form[field])
      ? validation.fieldErrors[field]
      : undefined;
  const sectionErrorCount = (section: EventFormSection) =>
    SECTIONS.find((item) => item.id === section)?.fields.filter((field) =>
      Boolean(fieldError(field)),
    ).length ?? 0;

  function handleTabKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    let nextIndex = index;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % SECTIONS.length;
    else if (event.key === "ArrowLeft")
      nextIndex = (index - 1 + SECTIONS.length) % SECTIONS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = SECTIONS.length - 1;
    else return;
    event.preventDefault();
    setActiveSection(SECTIONS[nextIndex].id);
    tabRefs.current[nextIndex]?.focus();
  }

  function renderField(
    field: EventFormField,
    label: string,
    type: "text" | "number" | "date" | "time" = "text",
    options: { required?: boolean; min?: number; placeholder?: string } = {},
  ) {
    const id = `${idPrefix}-${field}`;
    const error = fieldError(field);
    return (
      <div>
        <label
          htmlFor={id}
          className="mb-1 block font-mono text-[10px] uppercase text-zinc-500"
        >
          {label}
          {options.required ? " *" : ""}
        </label>
        <input
          id={id}
          type={type}
          min={options.min}
          placeholder={options.placeholder}
          value={String(form[field] ?? "")}
          onChange={(event) => update(field, event.target.value)}
          aria-invalid={Boolean(error)}
          aria-required={options.required || undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="field-input min-w-0 text-xs"
        />
        {error && (
          <p
            id={`${id}-error`}
            role="alert"
            className="mt-1 text-[11px] text-rose-700"
          >
            {error}
          </p>
        )}
      </div>
    );
  }

  function renderTextarea(field: EventFormField, label: string, rows = 3) {
    const id = `${idPrefix}-${field}`;
    return (
      <div>
        <label
          htmlFor={id}
          className="mb-1 block font-mono text-[10px] uppercase text-zinc-500"
        >
          {label}
        </label>
        <textarea
          id={id}
          rows={rows}
          value={String(form[field] ?? "")}
          onChange={(event) => update(field, event.target.value)}
          className="field-input min-w-0 text-xs"
        />
      </div>
    );
  }

  const payload = formStateToPayload(form);
  const parsedFee = Number(form.fee);
  const previewEvent = {
    _id: eventId || "event-preview",
    ...payload,
    status: mode === "create" ? "open" : form.status,
    fee: Number.isFinite(parsedFee) && parsedFee >= 0 ? parsedFee : 0,
    club: { name: club?.name ?? "", slug: club?.slug ?? "" },
    approvedCount: 0,
    waitlistedCount: 0,
  };
  const discoveryPreview = toDiscoveryEvent(previewEvent);
  const previewFields = {
    eventType: Boolean(form.eventType),
    category: Boolean(form.category),
    format: Boolean(form.format),
    date: Boolean(form.date),
    fee: form.fee !== "" && Number.isFinite(parsedFee) && parsedFee >= 0,
  };

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Event form sections"
        className="flex gap-1 overflow-x-auto border-b border-zinc-200 pb-2"
      >
        {SECTIONS.map((section, index) => {
          const errorCount = sectionErrorCount(section.id);
          const selected = activeSection === section.id;
          return (
            <button
              key={section.id}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              id={`${idPrefix}-tab-${section.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`${idPrefix}-panel-${section.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActiveSection(section.id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
              className={`shrink-0 rounded px-2.5 py-2 text-left text-[11px] font-medium focus:outline-none focus:ring-2 focus:ring-brand-500/30 ${selected ? "border-b-2 border-brand-600 text-brand-800" : "text-zinc-600 hover:bg-zinc-100"}`}
            >
              <span>{section.label}</span>
              {errorCount > 0 && (
                <span
                  aria-label={`${errorCount} validation errors`}
                  className="ml-1.5 rounded-full bg-rose-100 px-1.5 py-0.5 font-mono text-[10px] text-rose-700"
                >
                  {errorCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {showValidationErrors && !validation.valid && (
        <div
          role="alert"
          className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
        >
          {Object.values(validation.fieldErrors)[0] ||
            "Please fix the highlighted fields before continuing."}
        </div>
      )}

      {validation.warnings.map((warning) => (
        <p key={warning} role="status" className="text-[11px] text-amber-700">
          {warning}
        </p>
      ))}

      <section
        id={`${idPrefix}-panel-essentials`}
        role="tabpanel"
        aria-labelledby={`${idPrefix}-tab-essentials`}
        hidden={activeSection !== "essentials"}
        className="space-y-4"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor={`${idPrefix}-name`}
              className="mb-1 block font-mono text-[10px] uppercase text-zinc-500"
            >
              Event Title *
            </label>
            <input
              id={`${idPrefix}-name`}
              type="text"
              aria-required="true"
              value={form.name}
              onChange={(event) => {
                const name = event.target.value;
                onChange({
                  ...form,
                  name,
                  ...(mode === "create" && !slugManuallyEdited
                    ? { slug: slugifyEventName(name) }
                    : {}),
                });
              }}
              aria-invalid={Boolean(fieldError("name"))}
              aria-describedby={
                fieldError("name") ? `${idPrefix}-name-error` : undefined
              }
              className="field-input min-w-0 text-xs"
            />
            {fieldError("name") && (
              <p
                id={`${idPrefix}-name-error`}
                role="alert"
                className="mt-1 text-[11px] text-rose-700"
              >
                {fieldError("name")}
              </p>
            )}
          </div>
          {mode === "create" ? (
            <div>
              <label
                htmlFor={`${idPrefix}-slug`}
                className="mb-1 block font-mono text-[10px] uppercase text-zinc-500"
              >
                URL Slug *
              </label>
              <input
                id={`${idPrefix}-slug`}
                type="text"
                aria-required="true"
                value={form.slug}
                onChange={(event) => {
                  setSlugManuallyEdited(true);
                  update("slug", event.target.value);
                }}
                aria-invalid={Boolean(fieldError("slug"))}
                aria-describedby={
                  fieldError("slug") ? `${idPrefix}-slug-error` : undefined
                }
                className="field-input min-w-0 font-mono text-xs"
              />
              {fieldError("slug") && (
                <p
                  id={`${idPrefix}-slug-error`}
                  role="alert"
                  className="mt-1 text-[11px] text-rose-700"
                >
                  {fieldError("slug")}
                </p>
              )}
              {form.slug && (
                <p
                  className="mt-1 truncate font-mono text-[10px] text-zinc-500"
                  aria-live="polite"
                >
                  /events/{form.slug}
                </p>
              )}
            </div>
          ) : (
            <div>
              <span className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
                URL Slug
              </span>
              <span className="inline-flex min-h-10 items-center rounded border border-zinc-200 bg-zinc-50 px-3 font-mono text-xs text-zinc-700">
                {form.slug}
              </span>
              {fieldError("slug") && (
                <p role="alert" className="mt-1 text-[11px] text-rose-700">
                  {fieldError("slug")}
                </p>
              )}
            </div>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {mode === "edit" && (
            <div>
              <label
                htmlFor={`${idPrefix}-status`}
                className="mb-1 block font-mono text-[10px] uppercase text-zinc-500"
              >
                Status
              </label>
              <select
                id={`${idPrefix}-status`}
                value={form.status}
                onChange={(event) => update("status", event.target.value)}
                className="field-input text-xs"
              >
                <option value="draft">Draft</option>
                <option value="open">Open</option>
                {mode === "edit" && <option value="closed">Closed</option>}
                {mode === "edit" && (
                  <option value="completed">Completed</option>
                )}
              </select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            {renderField("date", "Event Date", "date")}
            {renderField("time", "Time (optional)", "time")}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {renderField("registrationOpensAt", "Registration Opens", "date")}
          {renderField(
            "registrationOpensAtTime",
            "Opening Time (optional)",
            "time",
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {renderField("registrationDeadline", "Registration Deadline", "date")}
          {renderField(
            "registrationDeadlineTime",
            "Deadline Time (optional)",
            "time",
          )}
        </div>
      </section>

      <section
        id={`${idPrefix}-panel-discovery`}
        role="tabpanel"
        aria-labelledby={`${idPrefix}-tab-discovery`}
        hidden={activeSection !== "discovery"}
        className="space-y-4"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor={`${idPrefix}-eventType`}
              className="mb-1 block font-mono text-[10px] uppercase text-zinc-500"
            >
              Event Type
            </label>
            <select
              id={`${idPrefix}-eventType`}
              value={form.eventType}
              onChange={(event) => update("eventType", event.target.value)}
              className="field-input text-xs"
            >
              <option value="">Select event type</option>
              {EVENT_TYPES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-category`}
              className="mb-1 block font-mono text-[10px] uppercase text-zinc-500"
            >
              Category
            </label>
            <select
              id={`${idPrefix}-category`}
              value={form.category}
              onChange={(event) => update("category", event.target.value)}
              className="field-input text-xs"
            >
              <option value="">Select category</option>
              {EVENT_CATEGORIES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </div>
        </div>
        <fieldset>
          <legend className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
            Format
          </legend>
          <div
            className="inline-flex rounded border border-zinc-200 p-1"
            role="group"
            aria-label="Event format"
          >
            {(["Offline", "Online"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={form.format === value}
                onClick={() =>
                  update("format", form.format === value ? "" : value)
                }
                className={`rounded px-3 py-1.5 text-xs ${form.format === value ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-zinc-100"}`}
              >
                {value}
              </button>
            ))}
          </div>
        </fieldset>
        {renderField(
          "venue",
          form.format === "Online"
            ? "Platform / Meeting Info"
            : "Venue / Campus Location",
          "text",
          {
            placeholder:
              form.format === "Online"
                ? "e.g. Zoom or Google Meet"
                : "e.g. Main auditorium",
          },
        )}
      </section>

      <section
        id={`${idPrefix}-panel-pricing`}
        role="tabpanel"
        aria-labelledby={`${idPrefix}-tab-pricing`}
        hidden={activeSection !== "pricing"}
        className="space-y-4"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {renderField("fee", "Entry Fee (0 = Free)", "number", {
            min: 0,
            placeholder: "0",
          })}
          {renderField(
            "capacity",
            "Seat Capacity (blank = Unlimited)",
            "number",
            { min: 0, placeholder: "Unlimited" },
          )}
        </div>
        <label className="flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-lg border border-zinc-200/80 bg-zinc-50/70 px-3 py-2 text-xs text-zinc-700">
          <input
            type="checkbox"
            checked={form.waitlistEnabled}
            onChange={(event) =>
              update("waitlistEnabled", event.target.checked)
            }
            className="h-4 w-4 rounded border-zinc-300 text-brand-600"
          />
          <span>Enable waitlist when full</span>
        </label>
        {waitlistWarning && (
          <div
            role="alert"
            className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
          >
            {waitlistWarning}
          </div>
        )}
      </section>

      <section
        id={`${idPrefix}-panel-details`}
        role="tabpanel"
        aria-labelledby={`${idPrefix}-tab-details`}
        hidden={activeSection !== "details"}
        className="grid gap-3 sm:grid-cols-2"
      >
        {renderTextarea("description", "Description", 3)}
        {renderTextarea("prize", "Prize / Rewards", 2)}
        {renderTextarea("teamSize", "Team Size", 2)}
        {renderTextarea("expectations", "Expectations", 3)}
        {renderTextarea("rules", "Rules", 3)}
        {renderTextarea("perks", "Perks", 2)}
        {renderTextarea("contactInfo", "Contact Information", 2)}
      </section>

      <section
        id={`${idPrefix}-panel-preview`}
        role="tabpanel"
        aria-labelledby={`${idPrefix}-tab-preview`}
        hidden={activeSection !== "preview"}
        className="space-y-3"
      >
        <EventCard
          event={discoveryPreview}
          previewMode
          previewFields={previewFields}
        />
      </section>
    </div>
  );
}
