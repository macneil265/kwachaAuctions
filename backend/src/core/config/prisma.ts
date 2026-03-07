import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { env } from "./env";

if (!env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required");
}

const adapter = new PrismaPg({
  connectionString: env.DATABASE_URL,
});

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
    log: ["error", "warn"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export async function checkDatabaseConnection(): Promise<void> {
  await prisma.$queryRaw`SELECT 1`;
}

export async function getDatabasePing(): Promise<{ dbTime: string; dbVersion: string }> {
  const rows = await prisma.$queryRaw<Array<{ db_time: Date; db_version: string }>>`
    SELECT NOW() AS db_time, version() AS db_version
  `;

  const row = rows[0];
  return {
    dbTime: new Date(row.db_time).toISOString(),
    dbVersion: row.db_version,
  };
}
