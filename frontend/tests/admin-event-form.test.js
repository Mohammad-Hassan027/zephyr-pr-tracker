"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const {
  createEmptyEventForm,
  createUniqueEventSlug,
  eventToFormState,
  formStateToPayload,
  slugifyEventName,
  isValidEventSlug,
  splitDateAndTime,
  combineDateAndTime,
  validateEventFormInput,
} = require("../lib/admin-event-form.js");
const { getRegistrationStatus } = require("../lib/registration-status.js");

assert.equal(slugifyEventName("  Café & Code!!  "), "cafe-code");
assert.equal(slugifyEventName("---Two---Words---"), "two-words");
assert.equal(slugifyEventName("Spring   Tech Summit"), "spring-tech-summit");
assert.equal(isValidEventSlug("event-2026"), true);
assert.equal(isValidEventSlug("Event--2026"), false);
assert.equal(isValidEventSlug("event_2026"), false);

assert.deepEqual(splitDateAndTime("2026-03-10T00:00:00.000Z"), {
  date: "2026-03-10",
  time: "",
});
assert.deepEqual(splitDateAndTime(new Date(2026, 2, 10, 0, 0, 0, 0)), {
  date: "2026-03-10",
  time: "00:00",
});
assert.equal(combineDateAndTime("2026-02-31", ""), "");

const roundTripDate = "2026-08-17";
const roundTripTime = "18:45";
const roundTripIso = combineDateAndTime(roundTripDate, roundTripTime);
assert.deepEqual(splitDateAndTime(roundTripIso), {
  date: roundTripDate,
  time: roundTripTime,
});

const dateOnlyIso = combineDateAndTime("2099-08-17", "");
assert.match(dateOnlyIso, /^2099-08-17T23:59:59\.999Z$/);
assert.deepEqual(splitDateAndTime(dateOnlyIso), {
  date: "2099-08-17",
  time: "",
});

const emptyForm = createEmptyEventForm("draft");
assert.equal(emptyForm.status, "draft");
assert.equal(emptyForm.eventType, "");
assert.equal(emptyForm.contactInfo, "");
assert.equal(createUniqueEventSlug("summit", []), "summit-copy");
assert.equal(
  createUniqueEventSlug("summit", [
    { slug: "summit-copy" },
    { slug: "summit-copy-2" },
  ]),
  "summit-copy-3",
);

const storedEvent = {
  name: "Workshop",
  slug: "workshop",
  description: "Hands-on",
  venue: "Main Hall",
  fee: 25,
  capacity: 40,
  date: "2099-04-05T13:45:00.000Z",
  registrationDeadline: "2099-04-04T16:30:00.000Z",
  eventType: "Workshop",
  category: "Technology",
  format: "Online",
  prize: "Awards",
  teamSize: "2-4",
  expectations: "Bring a laptop",
  rules: "Be kind",
  perks: "Food",
  contactInfo: "team@example.test",
  status: "closed",
  waitlistEnabled: false,
};
const loadedForm = eventToFormState(storedEvent);
assert.equal(
  loadedForm.registrationDeadlineTime,
  splitDateAndTime(storedEvent.registrationDeadline).time,
);
assert.equal(loadedForm.eventType, "Workshop");
assert.equal(loadedForm.contactInfo, "team@example.test");
const loadedPayload = formStateToPayload(loadedForm);
for (const key of [
  "eventType",
  "category",
  "format",
  "prize",
  "teamSize",
  "registrationDeadline",
  "expectations",
  "rules",
  "perks",
  "contactInfo",
]) {
  if (key === "registrationDeadline") {
    assert.equal(typeof loadedPayload[key], "string");
  } else {
    assert.equal(loadedPayload[key], storedEvent[key]);
  }
}

const existingEvents = [
  { _id: "one", slug: "same-slug" },
  { _id: "two", slug: "other-event" },
];
const duplicate = validateEventFormInput(
  {
    name: "Valid name",
    slug: "same-slug",
    fee: "0",
    capacity: "",
    date: "2099-01-01",
    time: "",
    status: "open",
  },
  { existingEvents },
);
assert.equal(duplicate.valid, false);
assert.match(duplicate.fieldErrors.slug, /already used/);

const currentEvent = validateEventFormInput(
  {
    name: "Valid name",
    slug: "same-slug",
    fee: "0",
    capacity: "",
    date: "2099-01-01",
    status: "open",
  },
  { existingEvents, currentEventId: "one" },
);
assert.equal(currentEvent.fieldErrors.slug, undefined);

const pastOpen = validateEventFormInput({
  name: "Valid name",
  slug: "valid-name",
  fee: "0",
  date: "2020-01-01",
  time: "10:00",
  status: "open",
});
assert.match(pastOpen.fieldErrors.date, /future|past|scheduled/i);

const negativeFee = validateEventFormInput({
  name: "Valid name",
  slug: "valid-name",
  fee: "-5",
  status: "draft",
});
assert.match(negativeFee.fieldErrors.fee, /non-negative/i);

const deadlineAfterEvent = validateEventFormInput({
  name: "Valid name",
  slug: "valid-name",
  fee: "0",
  date: "2099-01-01",
  time: "10:00",
  registrationDeadline: "2099-01-01",
  registrationDeadlineTime: "11:00",
  status: "open",
});
assert.match(
  deadlineAfterEvent.fieldErrors.registrationDeadline,
  /on or before/i,
);

// Registration opening window is part of the form state, payload, and validation.
const openingForm = {
  ...createEmptyEventForm("open"),
  name: "Opening Event",
  slug: "opening-event",
  fee: "0",
  capacity: "",
  date: "2099-05-10",
  time: "10:00",
  registrationOpensAt: "2099-05-01",
  registrationOpensAtTime: "09:00",
  registrationDeadline: "2099-05-09",
  registrationDeadlineTime: "18:00",
};
assert.equal(openingForm.registrationOpensAt, "2099-05-01");

const openingPayload = formStateToPayload(openingForm);
assert.equal(
  openingPayload.registrationOpensAt,
  combineDateAndTime("2099-05-01", "09:00"),
);

const openingRoundTrip = eventToFormState({
  ...storedEvent,
  registrationOpensAt: openingPayload.registrationOpensAt,
});
assert.equal(openingRoundTrip.registrationOpensAt, "2099-05-01");
assert.equal(openingRoundTrip.registrationOpensAtTime, "09:00");

const openingAfterDeadline = validateEventFormInput({
  ...openingForm,
  registrationOpensAt: "2099-05-10",
});
assert.match(
  openingAfterDeadline.fieldErrors.registrationOpensAt,
  /on or before/i,
);

// A future opening time produces the opening_soon registration state.
assert.equal(
  getRegistrationStatus(
    {
      status: "open",
      date: openingPayload.date,
      registrationOpensAt: openingPayload.registrationOpensAt,
      registrationDeadline: openingPayload.registrationDeadline,
      capacity: null,
      approvedCount: 0,
    },
    new Date("2099-04-01T00:00:00.000Z"),
  ),
  "opening_soon",
);

const root = path.resolve(__dirname, "..");
const createModal = fs.readFileSync(
  path.join(root, "features/admin-dashboard/modals/CreateEventModal.tsx"),
  "utf8",
);
const editModal = fs.readFileSync(
  path.join(root, "features/admin-dashboard/modals/EditEventModal.tsx"),
  "utf8",
);
const eventsPanel = fs.readFileSync(
  path.join(root, "features/admin-dashboard/AdminEventsPanel.tsx"),
  "utf8",
);
const dashboardHook = fs.readFileSync(
  path.join(root, "features/admin-dashboard/useAdminDashboard.ts"),
  "utf8",
);
assert.match(createModal, /<EventFormBody/);
assert.match(editModal, /<EventFormBody/);
assert.match(eventsPanel, />\s*Duplicate\s*<\/span>/);
assert.match(dashboardHook, /function openDuplicateEvent\s*\(/);

console.log("Admin event form helper tests passed.");
