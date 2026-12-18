export type EventFormDateParts = {
  date: string;
  time: string;
};

export type EventFormInput = {
  name?: string;
  slug?: string;
  fee?: string | number | null;
  capacity?: string | number | null;
  date?: string | Date | null;
  time?: string;
  registrationDeadline?: string | Date | null;
  registrationDeadlineTime?: string;
  status?: string;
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
