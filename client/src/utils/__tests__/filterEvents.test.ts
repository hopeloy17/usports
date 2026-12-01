import type { Event } from "../../context/EventContext";
import { filterEvents, hasEventPassed, isUpcomingActiveEvent } from "../filterEvents";

// Builds a dateTime string from local time so tests pass in any timezone
function localDateTime(year: number, month: number, day: number, hour: number, minute = 0): string {
  return new Date(year, month - 1, day, hour, minute).toISOString();
}

const referenceNow = new Date(2026, 9, 20, 12, 0); // Oct 20, 2026 12:00 local

function makeEvent(overrides: Partial<Event>): Event {
  return {
    id: "0",
    name: "Test Game",
    sport: "Basketball",
    venue: "Spoelhof Fieldhouse",
    dateTime: localDateTime(2026, 10, 20, 19),
    joinedCount: 1,
    minPlayers: 10,
    skillLevel: "Intermediate",
    status: "open",
    host: "John D.",
    roster: ["John D."],
    isJoinedByMe: false,
    ...overrides,
  };
}

const basketballGame = makeEvent({
  id: "1",
  sport: "Basketball",
  skillLevel: "Intermediate",
  dateTime: localDateTime(2026, 10, 20, 19),
});

const soccerGame = makeEvent({
  id: "2",
  sport: "Soccer",
  skillLevel: "Beginner",
  dateTime: localDateTime(2026, 10, 21, 17, 30),
});

const pastGame = makeEvent({
  id: "3",
  sport: "Tennis",
  skillLevel: "Advanced",
  dateTime: localDateTime(2026, 10, 19, 18),
});

const cancelledGame = makeEvent({
  id: "4",
  sport: "Volleyball",
  skillLevel: "Intermediate",
  status: "cancelled",
  dateTime: localDateTime(2026, 10, 22, 18),
});

const events = [basketballGame, soccerGame];

function ids(filteredEvents: Event[]): string[] {
  return filteredEvents.map((event) => event.id);
}

describe("filterEvents", () => {
  it("returns every upcoming active event when no filters are set", () => {
    expect(ids(filterEvents(events, {}, referenceNow))).toEqual(["1", "2"]);
  });

  it("filters by sport", () => {
    expect(ids(filterEvents(events, { sport: "Soccer" }, referenceNow))).toEqual(["2"]);
  });

  it("matches sport case-insensitively", () => {
    expect(ids(filterEvents(events, { sport: "soccer" }, referenceNow))).toEqual(["2"]);
  });

  it("filters by skill level", () => {
    expect(ids(filterEvents(events, { skillLevel: "Intermediate" }, referenceNow))).toEqual(["1"]);
  });

  it("filters by date", () => {
    expect(ids(filterEvents(events, { date: "2026-10-21" }, referenceNow))).toEqual(["2"]);
  });

  it("requires every filter to match", () => {
    expect(filterEvents(events, { sport: "Basketball", skillLevel: "Beginner" }, referenceNow)).toEqual([]);
  });

  it("returns an empty list when nothing matches", () => {
    expect(filterEvents(events, { sport: "Curling" }, referenceNow)).toEqual([]);
  });

  it("excludes games that have already passed and games that are cancelled without mutating the source list", () => {
    const allEvents = [...events, pastGame, cancelledGame];

    expect(ids(filterEvents(allEvents, {}, referenceNow))).toEqual(["1", "2"]);
    expect(ids(filterEvents(allEvents, { sport: "Tennis" }, referenceNow))).toEqual([]);
    expect(ids(filterEvents(allEvents, { sport: "Volleyball" }, referenceNow))).toEqual([]);
    expect(ids(allEvents)).toEqual(["1", "2", "3", "4"]);
  });

  it("matches the date using the user's local day, not UTC", () => {
    const lateGame = makeEvent({ id: "3", dateTime: localDateTime(2026, 10, 20, 23, 30) });

    expect(ids(filterEvents([lateGame], { date: "2026-10-20" }, referenceNow))).toEqual(["3"]);
  });

  it("treats invalid dateTime values as passed / not visible", () => {
    const invalidDateGame = makeEvent({ id: "5", dateTime: "not-a-date" });

    expect(hasEventPassed(invalidDateGame, referenceNow)).toBe(true);
    expect(isUpcomingActiveEvent(invalidDateGame, referenceNow)).toBe(false);
    expect(filterEvents([invalidDateGame], {}, referenceNow)).toEqual([]);
  });
});
