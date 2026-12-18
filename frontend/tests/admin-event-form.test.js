"use strict";

const assert = require("assert");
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

assert.equal(slugifyEventName("  Café & Code!!  "), "cafe-code");
assert.equal(slugifyEventName("---Two---Words---"), "two-words");
assert.equal(isValidEventSlug("event-2026"), true);
assert.equal(isValidEventSlug("Event--2026"), false);

assert.deepEqual(splitDateAndTime("2026-03-10T00:00:00.000Z"), {
  date: "2026-03-10",
  time: "",
});
assert.match(combineDateAndTime("2026-03-10", "14:30"), /^\d{4}-\d{2}-\d{2}T/);
assert.equal(combineDateAndTime("2026-02-31", ""), "");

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
assert.deepEqual(formStateToPayload(loadedForm), {
  name: "Workshop",
  slug: "workshop",
  description: "Hands-on",
  venue: "",
  fee: 25,
  date: storedEvent.date,
  registrationDeadline: storedEvent.registrationDeadline,
  capacity: 40,
  status: "closed",
  waitlistEnabled: false,
  eventType: "Workshop",
  category: "Technology",
  format: "Online",
  prize: "Awards",
  teamSize: "2-4",
  expectations: "Bring a laptop",
  rules: "Be kind",
  perks: "Food",
  contactInfo: "team@example.test",
});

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

const deadlineAfterEvent = validateEventFormInput({
  name: "Valid name",
  slug: "valid-name",
  date: "2099-01-01",
  time: "10:00",
  registrationDeadline: "2099-01-01",
  registrationDeadlineTime: "11:00",
  status: "open",
});
assert.match(
  deadlineAfterEvent.fieldErrors.registrationDeadline,
  /on or before/,
);

console.log("Admin event form helper tests passed.");
