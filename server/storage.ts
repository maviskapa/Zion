import fs from 'node:fs';
import path from 'node:path';
import { createDatabase, checkpointDb } from './db.ts';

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

/**
 * Keep uploads at the path expected by Express while allowing the actual files
 * to live on a mounted persistent volume outside the application directory.
 * Existing local uploads are copied before switching the path to a symlink.
 */
export function linkPersistentUploads(appUploadsDir: string, persistentUploadsDir: string): void {
  const appPath = path.resolve(appUploadsDir);
  const persistentPath = path.resolve(persistentUploadsDir);
  fs.mkdirSync(path.dirname(appPath), { recursive: true });
  fs.mkdirSync(persistentPath, { recursive: true });

  if (appPath === persistentPath) return;

  try {
    const stat = fs.lstatSync(appPath);
    if (stat.isSymbolicLink()) {
      const target = path.resolve(path.dirname(appPath), fs.readlinkSync(appPath));
      if (target === persistentPath) return;
      fs.rmSync(appPath, { force: true });
    } else {
      fs.cpSync(appPath, persistentPath, { recursive: true, force: false, errorOnExist: false });
      fs.rmSync(appPath, { recursive: true, force: true });
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }

  fs.symlinkSync(persistentPath, appPath, 'dir');
}

export function openPersistentDatabase(): ReturnType<typeof createDatabase> {
  const dbPath = resolvePersistentDatabasePath();
  const db = createDatabase(dbPath);
  checkpointDb(db);
  return db;
}
