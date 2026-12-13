import { defineSchedule } from "eve/schedules";
import { sendLateUpdates } from "#lib/orders.ts";

/** Every 5 minutes: any order past its promised time gets one honest update, and the counter is alerted. */
export default defineSchedule({
  cron: "*/5 * * * *",
  run() {
    sendLateUpdates();
  },
});
