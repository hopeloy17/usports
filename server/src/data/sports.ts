export type DefaultSport = {
  name: string;
  category: string;
  typical_team_size: number;
};

// Canonical list of all sports supported by the app (matches Host a Game options).
// ensureDefaultSports() upserts these on server startup with ignoreDuplicates so existing IDs stay intact.
export const DEFAULT_SPORTS: DefaultSport[] = [
  { name: "Basketball", category: "team", typical_team_size: 5 },
  { name: "Tennis", category: "racquet", typical_team_size: 1 },
  { name: "Soccer", category: "team", typical_team_size: 11 },
  { name: "Volleyball", category: "team", typical_team_size: 6 },
  { name: "Football", category: "team", typical_team_size: 7 },
  { name: "Frisbee", category: "team", typical_team_size: 7 },
  { name: "Rock Climbing", category: "individual", typical_team_size: 1 },
  { name: "Spikeball", category: "team", typical_team_size: 2 },
];
