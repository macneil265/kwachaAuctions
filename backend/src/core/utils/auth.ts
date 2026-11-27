import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { env } from "../config/env";
import { getRedis, isRedisConfigured } from "../config/redis";

const SALT_ROUNDS = 12;
// lean-ctx: in-process refresh sessions when Redis is unavailable (single instance only); upgrade when a managed Redis is configured.
const refreshSessionMemory = new Map<string, { userId: string; expiresAt: number }>();

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

export function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(password, passwordHash);
}

export interface AccessTokenPayload {
  sub: string;
  email: string;
  impersonatedBy?: string;
  readOnly?: boolean;
}

function getJwtSecret(): string {
  if (!env.JWT_ACCESS_SECRET) {
    throw new Error("JWT_ACCESS_SECRET is missing");
  }
  return env.JWT_ACCESS_SECRET;
}

function getRefreshJwtSecret(): string {
  if (!env.JWT_REFRESH_SECRET) {
    throw new Error("JWT_REFRESH_SECRET is missing");
  }
  return env.JWT_REFRESH_SECRET;
}

export function signAccessToken(payload: AccessTokenPayload): string {
  const options: jwt.SignOptions = {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions["expiresIn"],
  };

  return jwt.sign(payload, getJwtSecret() as jwt.Secret, options);
}

export function signImpersonationToken(payload: AccessTokenPayload, expiresIn: jwt.SignOptions["expiresIn"] = "15m"): string {
  return jwt.sign(payload, getJwtSecret() as jwt.Secret, { expiresIn });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, getJwtSecret()) as jwt.JwtPayload;
  return {
    sub: String(decoded.sub),
    email: String(decoded.email),
    impersonatedBy: decoded.impersonatedBy ? String(decoded.impersonatedBy) : undefined,
    readOnly: Boolean(decoded.readOnly),
  };
}

export interface RefreshTokenPayload {
  sub: string;
  email: string;
  jti: string;
  tokenType: "refresh";
  exp: number;
}

export function createRefreshTokenId(): string {
  return randomUUID();
}

export function signRefreshToken(payload: Omit<RefreshTokenPayload, "exp">): string {
  const options: jwt.SignOptions = {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions["expiresIn"],
  };

  return jwt.sign(payload, getRefreshJwtSecret() as jwt.Secret, options);
}

export function verifyRefreshToken(token: string): RefreshTokenPayload {
  const decoded = jwt.verify(token, getRefreshJwtSecret()) as jwt.JwtPayload;
  return {
    sub: String(decoded.sub),
    email: String(decoded.email),
    jti: String(decoded.jti),
    tokenType: String(decoded.tokenType) as "refresh",
    exp: Number(decoded.exp),
  };
}

function getRefreshSessionKey(jti: string): string {
  return `auth:refresh:${jti}`;
}

export async function saveRefreshSession(jti: string, userId: string, exp: number): Promise<void> {
  if (!isRedisConfigured()) {
    refreshSessionMemory.set(jti, { userId, expiresAt: exp });
    return;
  }
  const redis = getRedis();
  const now = Math.floor(Date.now() / 1000);
  const ttl = Math.max(exp - now, 1);
  await redis.set(getRefreshSessionKey(jti), userId, { ex: ttl });
}

export async function getRefreshSession(jti: string): Promise<string | null> {
  if (!isRedisConfigured()) {
    const record = refreshSessionMemory.get(jti);
    if (!record) return null;
    if (record.expiresAt <= Math.floor(Date.now() / 1000)) {
      refreshSessionMemory.delete(jti);
      return null;
    }
    return record.userId;
  }
  const redis = getRedis();
  const value = await redis.get<string>(getRefreshSessionKey(jti));
  return value ?? null;
}

export async function revokeRefreshSession(jti: string): Promise<void> {
  if (!isRedisConfigured()) {
    refreshSessionMemory.delete(jti);
    return;
  }
  const redis = getRedis();
  await redis.del(getRefreshSessionKey(jti));
}
