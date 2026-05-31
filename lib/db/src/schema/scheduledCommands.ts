import { pgTable, serial, text, boolean, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const scheduledCommandsTable = pgTable("scheduled_commands", {
  id: serial("id").primaryKey(),
  command: text("command").notNull(),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
  label: text("label"),
  repeat: text("repeat", { enum: ["once", "daily", "weekly"] }).notNull().default("once"),
  enabled: boolean("enabled").notNull().default(true),
  lastRanAt: timestamp("last_ran_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertScheduledCommandSchema = createInsertSchema(scheduledCommandsTable).omit({
  id: true,
  createdAt: true,
  lastRanAt: true,
});

export type InsertScheduledCommand = z.infer<typeof insertScheduledCommandSchema>;
export type ScheduledCommand = typeof scheduledCommandsTable.$inferSelect;
