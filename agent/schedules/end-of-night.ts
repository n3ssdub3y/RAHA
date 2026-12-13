import { defineSchedule } from "eve/schedules";
import { notifyCounter } from "#lib/messages.ts";
import { endOfNightSummary } from "#lib/reports.ts";

export default defineSchedule({
  cron: "30 23 * * *",
  timezone: "Asia/Kolkata",
  run() {
    notifyCounter(endOfNightSummary());
  },
});
