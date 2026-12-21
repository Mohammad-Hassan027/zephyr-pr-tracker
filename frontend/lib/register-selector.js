/**
 * Pure helpers for the /register club & event selector.
 * Framework-agnostic so the search behavior (including events mapped as
 * `title` by the clubs-directory BFF) can be regression-tested from Node.
 */

function getEventDisplayName(event) {
  if (!event || typeof event !== "object") return "";
  const raw =
    typeof event.name === "string" && event.name.trim()
      ? event.name
      : event.title;
  return typeof raw === "string" ? raw.trim() : "";
}

function matchesClubDirectorySearch(club, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return true;

  const clubName = String(club?.name || "").toLowerCase();
  const clubSlug = String(club?.slug || "").toLowerCase();
  if (clubName.includes(q) || clubSlug.includes(q)) return true;

  const events = Array.isArray(club?.events) ? club.events : [];
  return events.some((event) =>
    getEventDisplayName(event).toLowerCase().includes(q),
  );
}

module.exports = {
  getEventDisplayName,
  matchesClubDirectorySearch,
};
