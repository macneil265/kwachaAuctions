import { Request, Response } from "express";
import { z } from "zod";
import { logger } from "../../core/config/logger";
import { prisma } from "../../core/config/prisma";

const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  role: z.enum(["buyer", "seller", "admin"]).optional(),
  search: z.string().trim().min(1).max(120).optional(),
});

const userIdParamsSchema = z.object({
  id: z.string().uuid(),
});

const updateUserRolesBodySchema = z.object({
  roles: z.array(z.enum(["buyer", "seller", "admin"])).min(1).max(3),
});

function normalizeRoles(roles: Array<"buyer" | "seller" | "admin">): Array<"buyer" | "seller" | "admin"> {
  const unique = Array.from(new Set(roles));
  if (!unique.includes("buyer")) {
    unique.unshift("buyer");
  }
  return unique;
}

export async function listUsers(req: Request, res: Response): Promise<void> {
  const parsed = listUsersQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ status: "error", message: "Invalid query", issues: parsed.error.flatten() });
    return;
  }

  const { page, limit, role, search } = parsed.data;
  const skip = (page - 1) * limit;
  const where = {
    ...(role ? { roles: { has: role } } : {}),
    ...(search
      ? {
          OR: [{ email: { contains: search, mode: "insensitive" as const } }, { name: { contains: search, mode: "insensitive" as const } }],
        }
      : {}),
  };

  try {
    const [items, total] = await prisma.$transaction([
      prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          email: true,
          name: true,
          roles: true,
          is_verified: true,
          is_banned: true,
          createdAt: true,
          authIdentities: {
            select: { provider: true },
          },
        },
      }),
      prisma.user.count({ where }),
    ]);

    res.json({
      status: "ok",
      data: {
        items: items.map((user) => ({
          id: user.id,
          email: user.email,
          name: user.name,
          roles: user.roles,
          isVerified: Boolean(user.is_verified),
          isBanned: Boolean(user.is_banned),
          createdAt: user.createdAt,
          authProviders: user.authIdentities.map((identity) => identity.provider),
        })),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
  } catch (error) {
    logger.error("Admin list users failed", error, { route: "/api/v1/admin/users" });
    res.status(500).json({ status: "error", message: "Failed to list users" });
  }
}

export async function updateUserRoles(req: Request, res: Response): Promise<void> {
  const parsedParams = userIdParamsSchema.safeParse(req.params);
  if (!parsedParams.success) {
    res.status(400).json({ status: "error", message: "Invalid user id", issues: parsedParams.error.flatten() });
    return;
  }

  const parsedBody = updateUserRolesBodySchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({ status: "error", message: "Invalid request body", issues: parsedBody.error.flatten() });
    return;
  }

  try {
    const updated = await prisma.user.update({
      where: { id: parsedParams.data.id },
      data: { roles: normalizeRoles(parsedBody.data.roles) as any },
      select: {
        id: true,
        email: true,
        name: true,
        roles: true,
        is_verified: true,
        is_banned: true,
        createdAt: true,
      },
    });

    res.json({
      status: "ok",
      message: "User roles updated",
      data: {
        user: {
          id: updated.id,
          email: updated.email,
          name: updated.name,
          roles: updated.roles,
          isVerified: Boolean(updated.is_verified),
          isBanned: Boolean(updated.is_banned),
          createdAt: updated.createdAt,
        },
      },
    });
  } catch (error) {
    logger.error("Admin update user roles failed", error, { route: "/api/v1/admin/users/:id/roles" });
    res.status(500).json({ status: "error", message: "Failed to update roles" });
  }
}

