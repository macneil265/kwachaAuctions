import { spawn, spawnSync } from "node:child_process";
import { type Request, type Response } from "express";
import { logger } from "../../core/config/logger";
import { env } from "../../core/config/env";

const commandAvailability = new Map<string, boolean>();

function isCommandAvailable(name: string): boolean {
  if (commandAvailability.has(name)) {
    return commandAvailability.get(name)!;
  }

  try {
    const result = spawnSync(name, ["--version"], { stdio: "ignore", env: buildPostgresEnv(), timeout: 5000 });
    const available = result.status === 0;
    commandAvailability.set(name, available);
    return available;
  } catch (error) {
    commandAvailability.set(name, false);
    logger.warn(`Command check failed for ${name}`, { error: error instanceof Error ? error.message : String(error) });
    return false;
  }
}

function requireDatabase(): string | null {
  if (env.SKIP_EXTERNAL_SERVICES) {
    return null;
  }
  return env.DATABASE_URL ?? null;
}

function buildPostgresEnv(): NodeJS.ProcessEnv {
  const baseEnv = { ...process.env };
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) {
    return baseEnv;
  }

  try {
    const parsed = new URL(databaseUrl);
    if (parsed.username) baseEnv.PGUSER = parsed.username;
    if (parsed.password) baseEnv.PGPASSWORD = parsed.password;
    if (parsed.hostname) baseEnv.PGHOST = parsed.hostname;
    if (parsed.port) baseEnv.PGPORT = parsed.port;
    const dbName = parsed.pathname?.startsWith("/") ? parsed.pathname.slice(1) : parsed.pathname;
    if (dbName) baseEnv.PGDATABASE = dbName;
    const sslMode = parsed.searchParams.get("sslmode");
    if (sslMode) baseEnv.PGSSLMODE = sslMode;
  } catch (error) {
    logger.warn("Unable to parse DATABASE_URL for pg environment overrides", {
      error: error instanceof Error ? error.message : String(error),
    });
  }

  return baseEnv;
}

function timestampedBackupName(): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  return `kwacha-auctions-backup-${stamp}.sql`;
}

export function streamDatabaseBackup(_req: Request, res: Response): void {
  const databaseUrl = requireDatabase();
  if (!databaseUrl) {
    res.status(503).json({ status: "error", message: "Database backup is not available right now" });
    return;
  }

  const fileName = timestampedBackupName();
  res.setHeader("Content-Type", "application/sql");
  res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
  res.setHeader("Cache-Control", "no-cache, no-store");

  if (!isCommandAvailable("pg_dump")) {
    res.status(503).json({ status: "error", message: "pg_dump is not installed on the server" });
    return;
  }

  const dump = spawn(
    "pg_dump",
    ["--no-owner", "--no-privileges", "--dbname", databaseUrl],
    { env: buildPostgresEnv(), stdio: ["ignore", "pipe", "pipe"] },
  );

  dump.stderr.on("data", (chunk) => {
    logger.warn("[admin-db] pg_dump", { detail: chunk.toString().trim() });
  });

  dump.on("error", (error) => {
    logger.error("pg_dump failed", error);
    res.destroy(error);
  });

  dump.on("close", (code) => {
    if (code !== 0) {
      const error = new Error("pg_dump exited with an error");
      logger.error("pg_dump closed with code", { code });
      res.destroy(error);
    }
  });

  res.on("close", () => {
    if (!dump.killed) {
      dump.kill("SIGTERM");
    }
  });

  dump.stdout.pipe(res);
}

interface BackupUploadRequest extends Request {
  file?: Express.Multer.File;
}

export async function restoreDatabaseBackup(req: BackupUploadRequest, res: Response): Promise<void> {
  const databaseUrl = requireDatabase();
  if (!databaseUrl) {
    res.status(503).json({ status: "error", message: "Database restore is not available right now" });
    return;
  }

  const file = req.file;
  if (!file) {
    res.status(400).json({ status: "error", message: "Upload a backup file to restore" });
    return;
  }

  if (!isCommandAvailable("psql")) {
    res.status(503).json({ status: "error", message: "psql is not installed on the server" });
    return;
  }

  const restore = spawn(
    "psql",
    ["--no-psqlrc", "--set", "ON_ERROR_STOP=on", "--single-transaction", "--dbname", databaseUrl],
    { env: buildPostgresEnv(), stdio: ["pipe", "pipe", "pipe"] },
  );

  let stderrOutput = "";
  restore.stderr.on("data", (chunk) => {
    stderrOutput += chunk.toString();
  });

  let responded = false;
  const sendResponse = (status: number, payload: unknown) => {
    if (responded) return;
    responded = true;
    res.status(status).json(payload);
  };

  restore.on("error", (error) => {
    logger.error("psql restore failed", error);
    sendResponse(500, { status: "error", message: "Unable to run psql restore", data: error.message });
  });

  restore.on("close", (code) => {
    if (code !== 0) {
      logger.warn("psql restore exited with code", { code, detail: stderrOutput });
      sendResponse(500, { status: "error", message: "Restore failed", data: stderrOutput });
      return;
    }

    sendResponse(200, { status: "ok", message: "Database restored from uploaded backup" });
  });

  restore.stdin.write(file.buffer);
  restore.stdin.end();
}
