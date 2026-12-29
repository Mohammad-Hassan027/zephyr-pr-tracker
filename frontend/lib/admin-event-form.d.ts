export type EventFormDateParts = {
  date: string;
  time: string;
};

export type EventFormStatus = "draft" | "open" | "closed" | "completed";

export type EventFormState = {
  name: string;
  shortTitle: string;
  slug: string;
  description: string;
  venue: string;
  mapLink: string;
  fee: string;
  date: string;
  time: string;
  registrationOpensAt: string;
  registrationOpensAtTime: string;
  registrationDeadline: string;
  registrationDeadlineTime: string;
  capacity: string;
  status: EventFormStatus;
  waitlistEnabled: boolean;
  eventType: string;
  category: string;
  format: string;
  chapters: string;
  eligibility: string;
  requiredMaterials: string;
  rulesUrl: string;
  bannerUrl: string;
  bannerAlt: string;
  featured: boolean;
  editionYear: string;
  prize: string;
  teamSize: string;
  expectations: string;
  rules: string;
  perks: string;
  contactInfo: string;
};

export type EventFormInput = Partial<EventFormState> & {
  date?: string | Date | null;
  registrationOpensAt?: string | Date | null;
  registrationDeadline?: string | Date | null;
};

export type EventFormPayload = Omit<
  EventFormState,
  | "time"
  | "registrationOpensAtTime"
  | "registrationDeadlineTime"
  | "fee"
  | "capacity"
  | "chapters"
  | "editionYear"
> & {
  fee: number;
  capacity: number | null;
  chapters: string[];
  editionYear: number;
  date: string | null;
  registrationOpensAt: string | null;
  registrationDeadline: string | null;
};

export type EventFormEvent = Omit<
  Partial<EventFormState>,
  | "fee"
  | "capacity"
  | "date"
  | "registrationOpensAt"
  | "registrationDeadline"
  | "chapters"
  | "editionYear"
> & {
  _id?: string;
  fee?: number | null;
  capacity?: number | null;
  date?: string | Date | null;
  registrationOpensAt?: string | Date | null;
  registrationDeadline?: string | Date | null;
  chapters?: string[] | string;
  editionYear?: number | string;
};

export type EventFormValidationOptions<
  TEvent = { _id?: string; slug?: string },
> = {
  existingEvents?: TEvent[];
  currentEventId?: string;
};

export type EventFormValidationResult = {
  valid: boolean;
  fieldErrors: Record<string, string>;
  warnings: string[];
};

export function createEmptyEventForm(status?: EventFormStatus): EventFormState;
export function createUniqueEventSlug(
  baseSlug: string,
  existingEvents?: Array<{ slug?: string | null }>,
): string;
export function eventToFormState(event?: EventFormEvent): EventFormState;
export function formStateToPayload(form: EventFormState): EventFormPayload;
export function slugifyEventName(name: string): string;
export function isValidEventSlug(slug: string): boolean;
export function splitDateAndTime(
  isoDate: string | Date | null | undefined,
): EventFormDateParts;
export function combineDateAndTime(dateStr: string, timeStr?: string): string;
export function validateEventFormInput<
  TEvent = { _id?: string; slug?: string },
>(
  form: EventFormInput,
  options?: EventFormValidationOptions<TEvent>,
): EventFormValidationResult;
