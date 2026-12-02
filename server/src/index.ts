import { app } from "./app";
import { ensureDefaultSports } from "./db";
import { startAtRiskNotifier } from "./services/atRiskNotifier";

const port = Number(process.env.PORT) || 3000;

app.listen(port, () => {
  console.log(`USports server running on port ${port}`);
});

// Seed any missing sports in the database catalog on startup
void ensureDefaultSports().catch((err) => {
  console.error("Failed to ensure default sports:", err);
});

// Started here rather than in app.ts so tests that import the app don't start a timer
startAtRiskNotifier();
