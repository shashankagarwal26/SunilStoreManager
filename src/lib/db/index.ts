import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { runMigrations } from "./migrations";

type GlobalWithDb = typeof globalThis & {
  __sunilStoreDb?: Database.Database;
};

export function resolveDatabasePath(filename?: string): string {
  const requested = filename ?? process.env.DATABASE_PATH ?? "./data/sunil-store.db";
  if (requested === ":memory:") return requested;
  return path.isAbsolute(requested)
    ? requested
    : path.resolve(/*turbopackIgnore: true*/ process.cwd(), requested);
}

export function openDatabase(filename?: string): Database.Database {
  const resolved = resolveDatabasePath(filename);
  if (resolved !== ":memory:") {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
  }

  const sqlite = new Database(resolved);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  runMigrations(sqlite);
  return sqlite;
}

/** Singleton connection used by the Next.js server. */
export function getDb(): Database.Database {
  const globalWithDb = globalThis as GlobalWithDb;
  if (!globalWithDb.__sunilStoreDb) {
    globalWithDb.__sunilStoreDb = openDatabase();
  }
  return globalWithDb.__sunilStoreDb;
}
