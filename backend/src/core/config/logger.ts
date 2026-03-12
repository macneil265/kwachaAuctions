import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { env } from "./env";

type LogLevel = "INFO" | "WARN" | "ERROR";

interface LogContext {
  [key: string]: unknown;
}

export interface RecentErrorEvent {
  id: string;
  timestamp: string;
  message: string;
  context?: LogContext;
}

const recentErrors: RecentErrorEvent[] = [];
const RECENT_ERROR_LIMIT = 200;

function recordErrorEvent(payload: RecentErrorEvent): void {
  recentErrors.unshift(payload);
  if (recentErrors.length > RECENT_ERROR_LIMIT) {
    recentErrors.length = RECENT_ERROR_LIMIT;
  }
}

export function getRecentErrors(limit = 20): RecentErrorEvent[] {
  return recentErrors.slice(0, Math.max(0, limit));
}

function ensureLogDir(): string {
  const resolvedDir = path.resolve(process.cwd(), env.LOG_DIR ?? "logs");
  if (!existsSync(resolvedDir)) {
    mkdirSync(resolvedDir, { recursive: true });
  }
  return resolvedDir;
}

function normalizeError(error: unknown): LogContext {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
    };
  }

  return { value: error };
}

function write(level: LogLevel, message: string, context?: LogContext): void {
  const timestamp = new Date().toISOString();
  const payload = {
    timestamp,
    level,
    message,
    ...(context ? { context } : {}),
  };

  const line = `${JSON.stringify(payload)}\n`;
  if (level === "ERROR") {
    if (context) {
      console.error(message, context);
    } else {
      console.error(message);
    }
  } else if (level === "WARN") {
    if (context) {
      console.warn(message, context);
    } else {
      console.warn(message);
    }
  } else {
    if (context) {
      console.log(message, context);
    } else {
      console.log(message);
    }
  }

  const dir = ensureLogDir();
  appendFileSync(path.join(dir, "backend.log"), line, "utf8");

  if (level === "ERROR") {
    recordErrorEvent({
      id: randomUUID(),
      timestamp,
      message,
      ...(context ? { context } : {}),
    });
    appendFileSync(path.join(dir, "error.log"), line, "utf8");
  }
}

export const logger = {
  info(message: string, context?: LogContext) {
    write("INFO", message, context);
  },
  warn(message: string, context?: LogContext) {
    write("WARN", message, context);
  },
  error(message: string, error?: unknown, context?: LogContext) {
    write("ERROR", message, {
      ...(context ?? {}),
      ...(error !== undefined ? { error: normalizeError(error) } : {}),
    });
  },
};
