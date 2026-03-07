import { user_role } from "@prisma/client";
import { NextFunction, Request, Response } from "express";
import { prisma } from "../../core/config/prisma";
import { verifyAccessToken } from "../../core/utils/auth";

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

    if (user.is_banned) {
      res.status(403).json({ status: "error", message: "Account is banned" });
      return;
    }

    req.user = user;
    next();
  } catch {
    res.status(401).json({ status: "error", message: "Unauthorized" });
  }
}

export function requireRole(allowedRoles: user_role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ status: "error", message: "Unauthorized" });
      return;
    }

    const userRoles = req.user.roles ?? [];
    const hasRole = userRoles.some((role) => allowedRoles.includes(role));
    if (!hasRole) {
      res.status(403).json({ status: "error", message: "Forbidden: insufficient role" });
      return;
    }

    next();
  };
}
