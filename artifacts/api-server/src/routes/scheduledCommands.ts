import { Router } from "express";
import { db, scheduledCommandsTable } from "@workspace/db";
import { eq, gte, and } from "drizzle-orm";
import {
  GetScheduledCommandParams,
  UpdateScheduledCommandParams,
  UpdateScheduledCommandBody,
  CreateScheduledCommandBody,
  DeleteScheduledCommandParams,
} from "@workspace/api-zod";

const router = Router();

// GET /scheduled-commands
router.get("/scheduled-commands", async (req, res) => {
  const commands = await db
    .select()
    .from(scheduledCommandsTable)
    .orderBy(scheduledCommandsTable.scheduledAt);
  res.json(commands);
});

// POST /scheduled-commands
router.post("/scheduled-commands", async (req, res) => {
  const parsed = CreateScheduledCommandBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const { command, scheduledAt, label, repeat, enabled } = parsed.data;
  const [created] = await db
    .insert(scheduledCommandsTable)
    .values({
      command,
      scheduledAt: new Date(scheduledAt),
      label: label ?? null,
      repeat: repeat as "once" | "daily" | "weekly",
      enabled: enabled ?? true,
    })
    .returning();
  res.status(201).json(created);
});

// GET /scheduled-commands/upcoming — must be before /:id
router.get("/scheduled-commands/upcoming", async (req, res) => {
  const now = new Date();
  const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const commands = await db
    .select()
    .from(scheduledCommandsTable)
    .where(
      and(
        gte(scheduledCommandsTable.scheduledAt, now),
        eq(scheduledCommandsTable.enabled, true),
      ),
    )
    .orderBy(scheduledCommandsTable.scheduledAt);
  // Filter to within 24h in JS
  const upcoming = commands.filter((c) => c.scheduledAt <= in24h);
  res.json(upcoming);
});

// GET /scheduled-commands/:id
router.get("/scheduled-commands/:id", async (req, res) => {
  const params = GetScheduledCommandParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const [cmd] = await db
    .select()
    .from(scheduledCommandsTable)
    .where(eq(scheduledCommandsTable.id, params.data.id));
  if (!cmd) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json(cmd);
});

// PATCH /scheduled-commands/:id
router.patch("/scheduled-commands/:id", async (req, res) => {
  const params = UpdateScheduledCommandParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const parsed = UpdateScheduledCommandBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const updates: Record<string, unknown> = {};
  const d = parsed.data;
  if (d.command !== undefined) updates.command = d.command;
  if (d.scheduledAt !== undefined) updates.scheduledAt = new Date(d.scheduledAt);
  if (d.label !== undefined) updates.label = d.label;
  if (d.repeat !== undefined) updates.repeat = d.repeat;
  if (d.enabled !== undefined) updates.enabled = d.enabled;

  const [updated] = await db
    .update(scheduledCommandsTable)
    .set(updates)
    .where(eq(scheduledCommandsTable.id, params.data.id))
    .returning();
  if (!updated) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json(updated);
});

// DELETE /scheduled-commands/:id
router.delete("/scheduled-commands/:id", async (req, res) => {
  const params = DeleteScheduledCommandParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const [deleted] = await db
    .delete(scheduledCommandsTable)
    .where(eq(scheduledCommandsTable.id, params.data.id))
    .returning();
  if (!deleted) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.status(204).send();
});

export default router;
