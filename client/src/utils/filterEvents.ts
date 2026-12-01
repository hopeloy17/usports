import type { Event } from "../context/EventContext";
import type { SkillLevel } from "../context/ProfileContext";

export type EventFilters = {
  sport?: string;
  skillLevel?: SkillLevel;
  date?: string; // "YYYY-MM-DD" in the user's local time
};

// Converts an ISO dateTime into the user's local calendar day as "YYYY-MM-DD"
export function toLocalDateString(dateTime: string): string {
  const date = new Date(dateTime);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

// Returns true if the game's start time has already passed (or is invalid)
export function hasEventPassed(event: Event, now: Date = new Date()): boolean {
  const startTime = Date.parse(event.dateTime);
  return Number.isNaN(startTime) || startTime < now.getTime();
}

// Returns true if the game should be shown to students (not cancelled and not in the past)
export function isUpcomingActiveEvent(event: Event, now: Date = new Date()): boolean {
  return event.status !== "cancelled" && !hasEventPassed(event, now);
}

// Returns only upcoming, non-cancelled events that match every filter that is set
export function filterEvents(
  events: Event[],
  filters: EventFilters,
  now: Date = new Date(),
): Event[] {
  return events.filter((event) =>
    isUpcomingActiveEvent(event, now) &&
    (!filters.sport || event.sport.toLowerCase() === filters.sport.toLowerCase()) &&
    (!filters.skillLevel || event.skillLevel === filters.skillLevel) &&
    (!filters.date || toLocalDateString(event.dateTime) === filters.date)
  );
}
