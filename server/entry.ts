import fs from 'node:fs';
import path from 'node:path';
import {
  linkPersistentUploads,
  resolvePersistentDatabasePath,
  resolvePersistentUploadsDir,
} from './storage.ts';

// server.ts serves audio from <project>/public/uploads and opens its database
// through ZOIN_DB_PATH. Point those paths at durable storage before importing it.
const uploadsDir = resolvePersistentUploadsDir();
linkPersistentUploads(path.resolve(process.cwd(), 'public', 'uploads'), uploadsDir);
process.env.ZOIN_UPLOADS_DIR = uploadsDir;
process.env.ZOIN_DB_PATH = resolvePersistentDatabasePath();

// Import only after runtime storage paths are ready; server.ts initializes the
// database and static file middleware as soon as it is evaluated.
await import('../server.ts');
