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
  const [hours, minutes] = hasTime ? timeStr.split(":").map(Number) : [23, 59];
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hours > 23 ||
    minutes > 59
  ) {
    return null;
  }
  const parsed = new Date(
    year,
    month - 1,
    day,
    hours,
    minutes,
    hasTime ? 0 : 59,
    hasTime ? 0 : 999,
  );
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
  slugifyEventName,
  isValidEventSlug,
  splitDateAndTime,
  combineDateAndTime,
  validateEventFormInput,
};
