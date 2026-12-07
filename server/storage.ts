import fs from 'node:fs';
import path from 'node:path';
import { createDatabase, checkpointDb } from './server/db.ts';

export function resolvePersistentStorageDir(): string {
  const configured = process.env.ZOIN_DATA_DIR?.trim();
  if (configured) {
    const resolved = path.resolve(configured);
    fs.mkdirSync(resolved, { recursive: true });
    return resolved;
  }

  return path.resolve(process.cwd());
}

export function resolvePersistentDatabasePath(): string {
  if (process.env.ZOIN_DB_PATH?.trim()) {
    const configured = path.resolve(process.env.ZOIN_DB_PATH.trim());
    fs.mkdirSync(path.dirname(configured), { recursive: true });
    return configured;
  }

  const dataDir = resolvePersistentStorageDir();
  const dbPath = path.join(dataDir, 'zoin.db');
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  return dbPath;
}

export function resolvePersistentUploadsDir(): string {
  if (process.env.ZOIN_UPLOADS_DIR?.trim()) {
    const configured = path.resolve(process.env.ZOIN_UPLOADS_DIR.trim());
    fs.mkdirSync(configured, { recursive: true });
    return configured;
  }

  const dataDir = resolvePersistentStorageDir();
  const uploadsDir = path.join(dataDir, 'public', 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });
  return uploadsDir;
}

export function openPersistentDatabase(): ReturnType<typeof createDatabase> {
  const dbPath = resolvePersistentDatabasePath();
  const db = createDatabase(dbPath);
  checkpointDb(db);
  return db;
}
