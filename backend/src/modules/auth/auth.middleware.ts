import { NextFunction, Request, Response } from "express";
import { prisma } from "../../core/config/prisma";
import { verifyAccessToken } from "../../core/utils/auth";

type UserRole = "buyer" | "seller" | "admin";

function isUserBanned(user: unknown): boolean {
  const candidate = (user ?? {}) as Record<string, unknown>;
  return Boolean(candidate.is_banned ?? candidate.isBanned ?? false);
}

function extractUserRoles(user: unknown): string[] {
  const candidate = (user ?? {}) as Record<string, unknown>;
  const roles = Array.isArray(candidate.roles) ? candidate.roles.filter((value): value is string => typeof value === "string") : [];
  const role = typeof candidate.role === "string" && candidate.role.length > 0 ? [candidate.role] : [];
  return [...roles, ...role];
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      res.status(401).json({ status: "error", message: "Missing or invalid Authorization header" });
      return;
    }

    const token = authHeader.slice(7);
    const payload = verifyAccessToken(token);

    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user) {
      res.status(401).json({ status: "error", message: "Invalid token" });
      return;
    }

    if (isUserBanned(user)) {
      res.status(403).json({ status: "error", message: "Account is banned" });
      return;
    }

    req.user = user as unknown as Express.AuthUser;
    next();
  } catch {
    res.status(401).json({ status: "error", message: "Unauthorized" });
  }
}

export function requireRole(allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ status: "error", message: "Unauthorized" });
      return;
    }

    const userRoles = extractUserRoles(req.user);
    const hasRole = userRoles.some((role) => allowedRoles.includes(role as UserRole));
    if (!hasRole) {
      res.status(403).json({ status: "error", message: "Forbidden: insufficient role" });
      return;
    }

    next();
  };
}
