import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  linkPersistentUploads,
  resolvePersistentDatabasePath,
  resolvePersistentUploadsDir,
} from './storage.ts';

test('persistent storage paths honor configured data directory', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoin-storage-'));
  const previousDataDir = process.env.ZOIN_DATA_DIR;
  const previousDbPath = process.env.ZOIN_DB_PATH;
  const previousUploadsDir = process.env.ZOIN_UPLOADS_DIR;

  try {
    process.env.ZOIN_DATA_DIR = tempDir;
    delete process.env.ZOIN_DB_PATH;
    delete process.env.ZOIN_UPLOADS_DIR;

    assert.equal(resolvePersistentDatabasePath(), path.join(tempDir, 'zoin.db'));
    assert.equal(resolvePersistentUploadsDir(), path.join(tempDir, 'public', 'uploads'));
  } finally {
    if (previousDataDir === undefined) delete process.env.ZOIN_DATA_DIR;
    else process.env.ZOIN_DATA_DIR = previousDataDir;
    if (previousDbPath === undefined) delete process.env.ZOIN_DB_PATH;
    else process.env.ZOIN_DB_PATH = previousDbPath;
    if (previousUploadsDir === undefined) delete process.env.ZOIN_UPLOADS_DIR;
    else process.env.ZOIN_UPLOADS_DIR = previousUploadsDir;
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('persistent upload link preserves existing uploaded files', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoin-upload-link-'));
  const appUploads = path.join(tempDir, 'app', 'public', 'uploads');
  const durableUploads = path.join(tempDir, 'volume', 'uploads');
  const oldFile = path.join(appUploads, 'music', 'existing.mp3');

  try {
    fs.mkdirSync(path.dirname(oldFile), { recursive: true });
    fs.writeFileSync(oldFile, 'existing audio');

    linkPersistentUploads(appUploads, durableUploads);

    assert.equal(fs.readFileSync(path.join(durableUploads, 'music', 'existing.mp3'), 'utf8'), 'existing audio');
    assert.equal(fs.realpathSync(appUploads), fs.realpathSync(durableUploads));
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
