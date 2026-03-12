import { Request, Response } from "express";
import { z } from "zod";
import { getRecentErrors } from "../../core/config/logger";

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(20),
});

export async function listAdminErrors(req: Request, res: Response): Promise<void> {
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid query", issues: parsed.error.flatten() });
    return;
  }

  const items = getRecentErrors(parsed.data.limit);
  res.json({
    status: "ok",
    data: { items },
  });
}
