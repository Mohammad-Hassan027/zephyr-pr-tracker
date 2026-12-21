export function toTrimmedString(value) {
  return typeof value === "string" ? value.trim() : "";
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_CHARS_PATTERN = /^[+()\-.\s\d]+$/;
const PARTICIPATION_TYPES = ["individual", "team"];
const PAYMENT_METHODS = ["razorpay", "manual"];

function countDigits(value) {
  return String(value).replace(/\D/g, "").length;
}

/**
 * Express middleware validating POST /api/registrations payloads before they
 * reach Mongoose. Trims accepted string fields in place and returns a stable
 * 400 { error, code, details } envelope on failure.
 */
export function validateRegistrationSubmission(req, res, next) {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const fieldErrors = {};

  const studentName = toTrimmedString(body.studentName);
  if (studentName.length < 2 || studentName.length > 120) {
    fieldErrors.studentName = "Full name must be between 2 and 120 characters.";
  }

  const studentEmail = toTrimmedString(body.studentEmail);
  if (!studentEmail || studentEmail.length > 254 || !EMAIL_PATTERN.test(studentEmail)) {
    fieldErrors.studentEmail = "A valid email address is required.";
  }

  let studentPhone = toTrimmedString(body.studentPhone);
  if (studentPhone) {
    const digits = countDigits(studentPhone);
    if (!PHONE_CHARS_PATTERN.test(studentPhone) || digits < 7 || digits > 15) {
      fieldErrors.studentPhone = "Phone number must contain 7 to 15 digits.";
    }
  }

  const college = toTrimmedString(body.college);
  if (college.length > 200) {
    fieldErrors.college = "College name must be at most 200 characters.";
  }

  const clubSlug = toTrimmedString(body.clubSlug);
  if (clubSlug.length > 200) {
    fieldErrors.clubSlug = "Club identifier is too long.";
  }

  const eventSlug = toTrimmedString(body.eventSlug);
  if (eventSlug.length > 200) {
    fieldErrors.eventSlug = "Event identifier is too long.";
  }

  const referralCode = toTrimmedString(body.referralCode);
  if (referralCode.length > 50) {
    fieldErrors.referralCode = "Referral code is too long.";
  }

  const participationType = toTrimmedString(body.participationType).toLowerCase();
  if (participationType && !PARTICIPATION_TYPES.includes(participationType)) {
    fieldErrors.participationType = "Participation type must be 'individual' or 'team'.";
  }

  const teamName = toTrimmedString(body.teamName);
  if (teamName.length > 120) {
    fieldErrors.teamName = "Team name must be at most 120 characters.";
  }

  let teamMembers = [];
  if (body.teamMembers !== undefined && body.teamMembers !== null) {
    if (!Array.isArray(body.teamMembers)) {
      fieldErrors.teamMembers = "Team members must be an array.";
    } else if (body.teamMembers.length > 10) {
      fieldErrors.teamMembers = "A team may have at most 10 additional members.";
    } else {
      teamMembers = body.teamMembers.map((member) => ({
        name: toTrimmedString(member?.name).slice(0, 120),
        email: toTrimmedString(member?.email).toLowerCase(),
        phone: toTrimmedString(member?.phone),
        college: toTrimmedString(member?.college).slice(0, 200),
      }));
      teamMembers.forEach((member, index) => {
        if (member.email && !EMAIL_PATTERN.test(member.email)) {
          fieldErrors[`teamMembers.${index}.email`] = "Teammate email is invalid.";
        }
      });
    }
  }

  const paymentMethod = toTrimmedString(body.paymentMethod).toLowerCase();
  if (paymentMethod && !PAYMENT_METHODS.includes(paymentMethod)) {
    fieldErrors.paymentMethod = "Payment method must be 'razorpay' or 'manual'.";
  }

  if (body.joinWaitlist !== undefined && body.joinWaitlist !== null) {
    const waitlistValue = body.joinWaitlist;
    const validWaitlist =
      typeof waitlistValue === "boolean" ||
      ["true", "false", "1", "0"].includes(String(waitlistValue).toLowerCase());
    if (!validWaitlist) {
      fieldErrors.joinWaitlist = "joinWaitlist must be a boolean.";
    }
  }

  if (body.amount !== undefined && body.amount !== null && String(body.amount).trim() !== "") {
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount < 0) {
      fieldErrors.amount = "Amount must be a non-negative number.";
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return res.status(400).json({
      error: "Validation failed",
      code: "VALIDATION_ERROR",
      details: fieldErrors,
    });
  }

  req.body.studentName = studentName;
  req.body.studentEmail = studentEmail;
  req.body.studentPhone = studentPhone || undefined;
  req.body.college = college;
  req.body.clubSlug = clubSlug;
  req.body.eventSlug = eventSlug;
  req.body.referralCode = referralCode || undefined;
  if (participationType) req.body.participationType = participationType;
  if (teamName) req.body.teamName = teamName;
  if (teamMembers.length > 0) req.body.teamMembers = teamMembers;

  return next();
}

export function parsePagination(query = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  return { page, limit, skip };
}

export function buildDateFilter(from, to) {
  const filter = {};
  if (from) {
    const fromDate = new Date(String(from).trim());
    if (!isNaN(fromDate.getTime())) {
      filter.$gte = fromDate;
    }
  }
  if (to) {
    const toStr = String(to).trim();
    let toDate = new Date(toStr);
    if (/^\d{4}-\d{2}-\d{2}$/.test(toStr)) {
      toDate = new Date(`${toStr}T23:59:59.999Z`);
    }
    if (!isNaN(toDate.getTime())) {
      filter.$lte = toDate;
    }
  }
  return Object.keys(filter).length > 0 ? filter : null;
}
