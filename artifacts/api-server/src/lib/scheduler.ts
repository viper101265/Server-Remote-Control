import { db, scheduledCommandsTable } from "@workspace/db";
import { eq, lte, and } from "drizzle-orm";
import { logger } from "./logger";
import { sendCommandToPlugin } from "./websocket";

// Run scheduler every 30 seconds
const INTERVAL_MS = 30_000;

function addRepeat(date: Date, repeat: string): Date {
  const next = new Date(date);
  if (repeat === "daily") {
    next.setDate(next.getDate() + 1);
  } else if (repeat === "weekly") {
    next.setDate(next.getDate() + 7);
  }
  return next;
}

async function runScheduler() {
  try {
    const now = new Date();

    // Find all enabled commands whose scheduledAt <= now
    const due = await db
      .select()
      .from(scheduledCommandsTable)
      .where(
        and(
          eq(scheduledCommandsTable.enabled, true),
          lte(scheduledCommandsTable.scheduledAt, now),
        ),
      );

    for (const cmd of due) {
      logger.info({ command: cmd.command, id: cmd.id }, "Executing scheduled command");

      // Send to Minecraft plugin
      const sent = sendCommandToPlugin(cmd.command);
      if (!sent) {
        logger.warn({ id: cmd.id, command: cmd.command }, "Plugin not connected — command queued for next cycle");
        // Don't advance — retry next cycle when plugin reconnects
        continue;
      }

      // Advance or disable based on repeat
      if (cmd.repeat === "once") {
        await db
          .update(scheduledCommandsTable)
          .set({ lastRanAt: now, enabled: false })
          .where(eq(scheduledCommandsTable.id, cmd.id));
      } else {
        const nextDate = addRepeat(cmd.scheduledAt, cmd.repeat);
        await db
          .update(scheduledCommandsTable)
          .set({ lastRanAt: now, scheduledAt: nextDate })
          .where(eq(scheduledCommandsTable.id, cmd.id));
      }
    }
  } catch (err) {
    logger.error({ err }, "Scheduler error");
  }
}

export function startScheduler() {
  logger.info("Command scheduler started (CST-aware, 30s interval)");
  // Run immediately on start, then every interval
  runScheduler();
  setInterval(runScheduler, INTERVAL_MS);
}
