import { defineSchedule } from "eve/schedules";
import { notifyCounter } from "#lib/messages.ts";
import { runOutPattern } from "#lib/reports.ts";

/** Saturday noon: which dishes keep running out, so Imran preps more before the next Friday. */
export default defineSchedule({
  cron: "0 12 * * 6",
  timezone: "Asia/Kolkata",
  run() {
    notifyCounter(runOutPattern());
  },
});
