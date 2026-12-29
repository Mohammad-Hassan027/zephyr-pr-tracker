"use strict";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function pad(value) {
  return String(value).padStart(2, "0");
}

function slugifyEventName(name) {
  return String(name ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-+/g, "-");
}

function isValidEventSlug(slug) {
  return typeof slug === "string" && SLUG_PATTERN.test(slug);
}

function createUniqueEventSlug(baseSlug, existingEvents = []) {
  const base = slugifyEventName(baseSlug) || "event";
  const usedSlugs = new Set(
    existingEvents.map((event) => String(event?.slug ?? "").toLowerCase()),
  );
  let candidate = `${base}-copy`;
  let suffix = 2;
  while (usedSlugs.has(candidate)) {
    candidate = `${base}-copy-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

function splitDateAndTime(isoDate) {
  if (!isoDate) return { date: "", time: "" };
  const parsed = isoDate instanceof Date ? isoDate : new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return { date: "", time: "" };

  const iso = parsed.toISOString();
  if (
    isoDate instanceof Date === false &&
    /^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/.test(String(isoDate))
  ) {
    return { date: iso.slice(0, 10), time: "" };
  }

  if (
    parsed.getUTCHours() === 23 &&
    parsed.getUTCMinutes() === 59 &&
    parsed.getUTCSeconds() === 59 &&
    parsed.getUTCMilliseconds() === 999
  ) {
    return { date: iso.slice(0, 10), time: "" };
  }

  if (
    parsed.getHours() === 23 &&
    parsed.getMinutes() === 59 &&
    parsed.getSeconds() === 59 &&
    parsed.getMilliseconds() === 999
  ) {
    return {
      date: `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`,
      time: "",
    };
  }

  return {
    date: `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`,
    time: `${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`,
  };
}

function parseLocalDate(dateStr, timeStr) {
  if (typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return null;
  }
  const [year, month, day] = dateStr.split("-").map(Number);
  const hasTime = typeof timeStr === "string" && timeStr !== "";
  if (hasTime && !/^\d{2}:\d{2}$/.test(timeStr)) return null;
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  if (!hasTime) {
    // Canonical date-only semantics: the whole UTC day (matches the backend).
    const endOfDay = new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999));
    if (
      endOfDay.getUTCFullYear() !== year ||
      endOfDay.getUTCMonth() !== month - 1 ||
      endOfDay.getUTCDate() !== day
    ) {
      return null;
    }
    return endOfDay;
  }

  const [hours, minutes] = timeStr.split(":").map(Number);
  if (hours > 23 || minutes > 59) return null;
  const parsed = new Date(year, month - 1, day, hours, minutes, 0, 0);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }
  return parsed;
}

function combineDateAndTime(dateStr, timeStr = "") {
  if (!dateStr) return "";
  const parsed = parseLocalDate(dateStr, timeStr);
  return parsed ? parsed.toISOString() : "";
}

function createEmptyEventForm(status = "open") {
  return {
    name: "",
    shortTitle: "",
    slug: "",
    description: "",
    venue: "",
    mapLink: "",
    fee: "",
    date: "",
    time: "",
    registrationOpensAt: "",
    registrationOpensAtTime: "",
    registrationDeadline: "",
    registrationDeadlineTime: "",
    capacity: "",
    status,
    waitlistEnabled: true,
    eventType: "",
    category: "",
    format: "",
    chapters: "",
    eligibility: "",
    requiredMaterials: "",
    rulesUrl: "",
    bannerUrl: "",
    bannerAlt: "",
    featured: false,
    editionYear: "2027",
    prize: "",
    teamSize: "",
    expectations: "",
    rules: "",
    perks: "",
    contactInfo: "",
  };
}

function eventToFormState(event = {}) {
  const form = createEmptyEventForm(event.status || "open");
  const eventDate = splitDateAndTime(event.date);
  const opensAt = splitDateAndTime(event.registrationOpensAt);
  const deadline = splitDateAndTime(event.registrationDeadline);
  return {
    ...form,
    name: String(event.name ?? ""),
    shortTitle: String(event.shortTitle ?? ""),
    slug: String(event.slug ?? ""),
    description: String(event.description ?? ""),
    venue: String(event.venue ?? ""),
    mapLink: String(event.mapLink ?? ""),
    fee:
      event.fee === null || event.fee === undefined ? "0" : String(event.fee),
    date: eventDate.date,
    time: eventDate.time,
    registrationOpensAt: opensAt.date,
    registrationOpensAtTime: opensAt.time,
    registrationDeadline: deadline.date,
    registrationDeadlineTime: deadline.time,
    capacity:
      event.capacity === null || event.capacity === undefined
        ? ""
        : String(event.capacity),
    waitlistEnabled: event.waitlistEnabled !== false,
    eventType: String(event.eventType ?? ""),
    category: String(event.category ?? ""),
    format: String(event.format ?? ""),
    chapters: Array.isArray(event.chapters)
      ? event.chapters.join(", ")
      : String(event.chapters ?? ""),
    eligibility: String(event.eligibility ?? ""),
    requiredMaterials: String(event.requiredMaterials ?? ""),
    rulesUrl: String(event.rulesUrl ?? ""),
    bannerUrl: String(event.bannerUrl ?? ""),
    bannerAlt: String(event.bannerAlt ?? ""),
    featured: Boolean(event.featured),
    editionYear: String(event.editionYear ?? 2027),
    prize: String(event.prize ?? ""),
    teamSize: String(event.teamSize ?? ""),
    expectations: String(event.expectations ?? ""),
    rules: String(event.rules ?? ""),
    perks: String(event.perks ?? ""),
    contactInfo: String(event.contactInfo ?? ""),
  };
}

function formStateToPayload(form) {
  return {
    name: String(form.name ?? "").trim(),
    shortTitle: String(form.shortTitle ?? "").trim(),
    slug: String(form.slug ?? "").trim(),
    description: String(form.description ?? ""),
    venue: String(form.venue ?? ""),
    mapLink: String(form.mapLink ?? "").trim(),
    fee: form.fee === "" ? 0 : Number(form.fee),
    date: combineDateAndTime(form.date, form.time) || null,
    registrationOpensAt:
      combineDateAndTime(
        form.registrationOpensAt,
        form.registrationOpensAtTime,
      ) || null,
    registrationDeadline:
      combineDateAndTime(
        form.registrationDeadline,
        form.registrationDeadlineTime,
      ) || null,
    capacity: form.capacity === "" ? null : Number(form.capacity),
    status: form.status,
    waitlistEnabled: Boolean(form.waitlistEnabled),
    eventType: String(form.eventType ?? ""),
    category: String(form.category ?? ""),
    format: String(form.format ?? ""),
    chapters: String(form.chapters ?? "")
      .split(/[\n,]/)
      .map((chapter) => chapter.trim())
      .filter(Boolean),
    eligibility: String(form.eligibility ?? ""),
    requiredMaterials: String(form.requiredMaterials ?? ""),
    rulesUrl: String(form.rulesUrl ?? "").trim(),
    bannerUrl: String(form.bannerUrl ?? "").trim(),
    bannerAlt: String(form.bannerAlt ?? "").trim(),
    featured: Boolean(form.featured),
    editionYear:
      String(form.editionYear ?? "").trim() !== "" &&
      Number.isFinite(Number(form.editionYear))
      ? Number(form.editionYear)
      : 2027,
    prize: String(form.prize ?? ""),
    teamSize: String(form.teamSize ?? ""),
    expectations: String(form.expectations ?? ""),
    rules: String(form.rules ?? ""),
    perks: String(form.perks ?? ""),
    contactInfo: String(form.contactInfo ?? ""),
  };
}

function dateValue(form, dateField, timeField) {
  const date = form?.[dateField];
  if (!date) return null;
  if (date instanceof Date) return Number.isNaN(date.getTime()) ? null : date;
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const combined = combineDateAndTime(date, form?.[timeField] || "");
    return combined ? new Date(combined) : null;
  }
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function validateEventFormInput(
  form,
  { existingEvents = [], currentEventId } = {},
) {
  const fieldErrors = {};
  const warnings = [];
  const name = typeof form?.name === "string" ? form.name.trim() : "";
  const slug = typeof form?.slug === "string" ? form.slug.trim() : "";

  if (!name) fieldErrors.name = "Event title is required.";
  if (!slug) {
    fieldErrors.slug = "URL slug is required.";
  } else if (!isValidEventSlug(slug)) {
    fieldErrors.slug =
      "Use lowercase letters, numbers, and single hyphens only.";
  } else if (
    existingEvents.some(
      (event) =>
        String(event?._id ?? "") !== String(currentEventId ?? "") &&
        String(event?.slug ?? "")
          .trim()
          .toLowerCase() === slug.toLowerCase(),
    )
  ) {
    fieldErrors.slug = "This URL slug is already used by another event.";
  }

  const feeRaw = form?.fee;
  const fee =
    feeRaw === "" || feeRaw === null || feeRaw === undefined
      ? 0
      : Number(feeRaw);
  if (!Number.isFinite(fee) || fee < 0) {
    fieldErrors.fee = "Fee must be a non-negative number.";
  }

  const capacityRaw = form?.capacity;
  if (capacityRaw !== "" && capacityRaw !== null && capacityRaw !== undefined) {
    const capacity = Number(capacityRaw);
    if (!Number.isInteger(capacity) || capacity < 0) {
      fieldErrors.capacity =
        "Capacity must be a non-negative whole number or blank.";
    }
  }

  const eventDateProvided = Boolean(form?.date);
  const eventDate = dateValue(form, "date", "time");
  if (eventDateProvided && !eventDate) {
    fieldErrors.date = "Enter a valid event date and time.";
  } else if (String(form?.status ?? "open").toLowerCase() === "open") {
    if (!eventDate) {
      fieldErrors.date = "An event date in the future is required to publish.";
    } else if (eventDate.getTime() <= Date.now()) {
      fieldErrors.date = "Open events must be scheduled in the future.";
    }
  }

  const deadlineProvided = Boolean(form?.registrationDeadline);
  const deadline = dateValue(
    form,
    "registrationDeadline",
    "registrationDeadlineTime",
  );
  if (deadlineProvided && !deadline) {
    fieldErrors.registrationDeadline = "Enter a valid registration deadline.";
  } else if (
    eventDate &&
    deadline &&
    deadline.getTime() > eventDate.getTime()
  ) {
    fieldErrors.registrationDeadline =
      "Registration deadline must be on or before the event date and time.";
  }

  const opensAtProvided = Boolean(form?.registrationOpensAt);
  const opensAt = dateValue(
    form,
    "registrationOpensAt",
    "registrationOpensAtTime",
  );
  if (opensAtProvided && !opensAt) {
    fieldErrors.registrationOpensAt = "Enter a valid registration opening time.";
  } else if (opensAt && deadline && opensAt.getTime() > deadline.getTime()) {
    fieldErrors.registrationOpensAt =
      "Registration opening must be on or before the registration deadline.";
  } else if (opensAt && eventDate && opensAt.getTime() > eventDate.getTime()) {
    fieldErrors.registrationOpensAt =
      "Registration opening must be on or before the event date.";
  }

  if (eventDate && !form?.time) {
    warnings.push(
      "No event time is set; the event remains scheduled through the selected date.",
    );
  }
  if (String(form?.status ?? "open").toLowerCase() === "draft" && !eventDate) {
    warnings.push("Add a future date before publishing this draft.");
  }

  return {
    valid: Object.keys(fieldErrors).length === 0,
    fieldErrors,
    warnings,
  };
}

module.exports = {
  createEmptyEventForm,
  eventToFormState,
  formStateToPayload,
  createUniqueEventSlug,
  slugifyEventName,
  isValidEventSlug,
  splitDateAndTime,
  combineDateAndTime,
  validateEventFormInput,
};
