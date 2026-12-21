import registrationRepository from "../../repositories/registration.repository.js";
import { emailService } from "../email/email.service.js";
import { notificationQueue } from "../email/notification-queue.service.js";
import { statusEmitter } from "../../utils/statusEmitter.js";

export async function approveRegistrationAtomically(
  registration,
  session,
  performedBy = "system",
) {
  const eventId = registration.event?._id || registration.event;
  let reservedEvent = null;
  if (registration.seatReservedAt) {
    // A seat was already held when this paid registration was promoted from
    // the waitlist; consume the hold instead of reserving a second slot.
    reservedEvent = await registrationRepository.findEventById(eventId, session);
    if (!reservedEvent) return null;
    registration.seatReservedAt = null;
  } else {
    reservedEvent = await registrationRepository.reserveEventCapacity(
      eventId,
      session,
    );
    if (!reservedEvent) return null;
  }
  const wasWaitlisted = registration.status === "waitlisted";
  registration.regNo =
    registration.regNo ||
    (await registrationRepository.getNextRegistrationSequence(session));
  registration.status = "approved";
  registration.reviewedBy = performedBy;
  if (wasWaitlisted) registration.promotedAt = registration.promotedAt || new Date();
  if (!Array.isArray(registration.history)) registration.history = [];
  registration.history.push({
    action: registration.promotedAt ? "waitlist_promoted" : "approved",
    status: "approved",
    performedBy,
    note: registration.promotedAt ? "Promoted from waitlist and approved" : null,
    timestamp: new Date(),
  });
  await registration.save({ session });

  if (wasWaitlisted) {
    await registrationRepository.decrementEventWaitlist(eventId, session);
  }
  return reservedEvent;
}

export function dispatchRegistrationApproval(registration, event, club) {
  statusEmitter.emitStatusUpdate(String(registration._id || registration.id), {
    id: registration._id || registration.id,
    regNo: registration.regNo,
    status: registration.status,
    paymentState: registration.paymentState,
    paidAt: registration.paidAt,
    reviewedBy: registration.reviewedBy,
    event,
    club,
    history: registration.history,
  });

  notificationQueue.trackDispatch(async () => {
    try {
      await emailService.sendRegistrationApproved(registration, event, club);
    } catch (error) {
      console.error(
        "Non-blocking email dispatch failed for automatic registration approval:",
        error?.message || error,
      );
    }
  });
}
