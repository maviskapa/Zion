# Uploaded music disappearing after logout

The logout endpoint only invalidates the user's session; it does not delete music. The server stores track metadata in SQLite and the audio files under `public/uploads`. If those disappear after logging out, the most likely cause is that the app is running on an ephemeral or multi-instance host where each restart/instance has a different local filesystem.

The `dev` and `start` scripts now start through `server/entry.ts`, which prepares storage paths before the server starts. In production, configure `ZOIN_DATA_DIR` to a **persistent volume mounted at the same path for every app instance** (for example, `/var/lib/zoin`). The server keeps the expected `public/uploads` URL path linked to that volume and stores `zoin.db` there. Existing uploads in the application directory are copied to the durable directory on first startup.

A local directory or a symlink alone does not make storage durable on a host that deletes container filesystems. Configure the persistent disk/volume in your hosting provider, then set `ZOIN_DATA_DIR` to its mount path. If your platform does not offer a shared persistent disk, use managed object storage for audio and a managed database instead.

After deployment, upload a test track, log out and back in, then verify both that it remains in the catalog and that its `/uploads/music/...` audio URL plays. This also helps distinguish a catalog/database persistence issue from a missing audio file.
