import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";

const g = globalThis as unknown as { prisma?: PrismaClient };

function make() {
  const adapter = new PrismaNeon({
    connectionString: process.env.DATABASE_URL,
  });
  return new PrismaClient({ adapter });
}

export const db = g.prisma ?? make();
if (process.env.NODE_ENV !== "production") g.prisma = db;
