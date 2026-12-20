import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildFestivalTotals } from "../utils/festival-totals.js";

const now = new Date("2026-12-20T00:00:00.000Z");
const futureDate = "2027-02-20T10:00:00.000Z";

describe("festival totals", () => {
  it("counts unique approved published clubs and directory-visible events", () => {
    const totals = buildFestivalTotals({
      year: 2027,
      now,
      clubs: [
        { slug: "csi", status: "approved", published: true },
        { slug: "acm", status: "approved", published: true },
        { slug: "CSI", status: "approved", published: true },
        { slug: "draft-club", status: "pending", published: true },
        { slug: "rejected-club", status: "rejected", published: true },
        { slug: "hidden-club", status: "approved", published: false },
        { slug: "archived-club", status: "approved", published: true, archived: true },
      ],
      events: [
        { _id: "event-1", slug: "event-one", club: { slug: "csi" }, status: "open", date: futureDate },
        { _id: "event-2", slug: "event-two", club: { slug: "csi" }, status: "open", date: futureDate },
        { _id: "event-3", slug: "event-three", club: { slug: "acm" }, status: "open", date: futureDate },
        { _id: "draft-event", club: { slug: "csi" }, status: "draft", date: futureDate },
        { _id: "closed-event", club: { slug: "csi" }, status: "closed", date: futureDate },
        { _id: "completed-event", club: { slug: "csi" }, status: "completed", date: futureDate },
        { _id: "expired-event", club: { slug: "csi" }, status: "open", date: "2026-01-01T00:00:00.000Z" },
        { _id: "unpublished-event", club: { slug: "csi" }, status: "open", published: false, date: futureDate },
        { _id: "archived-event", club: { slug: "csi" }, status: "open", archived: true, date: futureDate },
        { _id: "unpublished-club-event", club: { slug: "hidden-club" }, status: "open", date: futureDate },
        { _id: "other-year-event", club: { slug: "csi" }, status: "open", editionYear: 2026, date: futureDate },
      ],
    });

    assert.deepEqual(totals, {
      year: 2027,
      publishedEventCount: 3,
      publishedChapterCount: 2,
    });
  });

  it("returns unavailable counts when an authoritative source is unavailable", () => {
    const totals = buildFestivalTotals({
      year: 2027,
      clubs: [],
      events: [],
      clubsAvailable: false,
      eventsAvailable: false,
    });

    assert.deepEqual(totals, {
      year: 2027,
      publishedEventCount: null,
      publishedChapterCount: null,
    });
  });
});
