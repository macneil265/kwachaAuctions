import { randomUUID } from "node:crypto";
import { NextFunction, Request, Response } from "express";
import { env } from "../config/env";

export const CSRF_COOKIE_NAME = "kwacha_csrf_token";
const CSRF_HEADER_NAME = "x-csrf-token";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function parseCookie(req: Request, name: string): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;

  for (const part of cookieHeader.split(";")) {
    const [key, ...valueParts] = part.trim().split("=");
    if (key === name) {
      const value = valueParts.join("=");
      return value ? decodeURIComponent(value) : null;
    }
  }

  return null;
}

function getFrontendOrigin(): string {
  return new URL(env.FRONTEND_URL).origin;
}

function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return false;
  return origin === getFrontendOrigin();
}

export function issueCsrfToken(res: Response, token?: string): string {
  const value = token ?? randomUUID();
  res.cookie(CSRF_COOKIE_NAME, value, {
    httpOnly: false,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
  return value;
}

export function clearCsrfToken(res: Response): void {
  res.clearCookie(CSRF_COOKIE_NAME, {
    httpOnly: false,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
}

export function csrfProtection(req: Request, res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const origin = req.headers.origin;
  const referer = req.headers.referer;
  const originOk = isAllowedOrigin(origin) || (!origin && referer?.startsWith(getFrontendOrigin()));
  if (!originOk) {
    res.status(403).json({ status: "error", message: "Invalid request origin" });
    return;
  }

  const cookieToken = parseCookie(req, CSRF_COOKIE_NAME);
  const headerToken = typeof req.headers[CSRF_HEADER_NAME] === "string" ? req.headers[CSRF_HEADER_NAME] : null;

  if (!cookieToken || !headerToken || cookieToken !== headerToken) {
    res.status(403).json({ status: "error", message: "Invalid CSRF token" });
    return;
  }

  next();
}
