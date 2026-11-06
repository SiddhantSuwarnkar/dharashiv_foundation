const { HttpError } = require("../lib/errors");
const { uuid } = require("../lib/validation");
const {
  purgeStagedFile,
  removeStoredFile,
  restoreStagedFile,
  stageStoredFile,
  writeUpload,
} = require("../storage/files");

async function addAnnouncementAttachment(pool, userId, announcementId, file) {
  const id = uuid(announcementId, "announcementId");
  const client = await pool.connect();
  let stored = null;
  try {
    await client.query("BEGIN");
    const announcement = await client.query("SELECT 1 FROM announcements WHERE id=$1 FOR UPDATE", [id]);
    if (!announcement.rowCount) throw new HttpError(404, "announcement_not_found", "Announcement not found.");
    stored = await writeUpload(file, "announcement-attachment");
    const { rows } = await client.query(
      `INSERT INTO files (uploaded_by,storage_path,original_name,mime_type,size_bytes,entity_type,entity_id)
       VALUES ($1,$2,$3,$4,$5,'ANNOUNCEMENT_ATTACHMENT',$6)
       RETURNING id,original_name,mime_type,size_bytes,created_at`,
      [userId, stored.storagePath, stored.originalName, stored.mimeType, stored.sizeBytes, id]
    );
    await client.query("COMMIT");
    return { ...rows[0], url: `/api/files/${rows[0].id}` };
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Announcement attachment transaction rollback failed.", { code: rollbackError.code || "unknown" });
    }
    if (stored) {
      try { await removeStoredFile(stored.storagePath); }
      catch (cleanupError) {
        console.error("Could not clean up an uncommitted announcement attachment.", { code: cleanupError.code || "unknown" });
      }
    }
    throw error;
  } finally {
    client.release();
  }
}

async function deleteAnnouncementAttachment(pool, announcementId, fileId) {
  const client = await pool.connect();
  let staged = null;
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT id,storage_path FROM files
        WHERE id=$1 AND entity_type='ANNOUNCEMENT_ATTACHMENT' AND entity_id=$2
        FOR UPDATE`,
      [uuid(fileId, "fileId"), uuid(announcementId, "announcementId")]
    );
    if (!rows[0]) throw new HttpError(404, "file_not_found", "Announcement attachment not found.");
    staged = await stageStoredFile(rows[0].storage_path);
    await client.query("DELETE FROM files WHERE id=$1", [rows[0].id]);
    await client.query("COMMIT");
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Announcement attachment deletion rollback failed.", { code: rollbackError.code || "unknown" });
    }
    try { await restoreStagedFile(staged); }
    catch (restoreError) {
      console.error("Could not restore an announcement attachment after deletion failed.", { code: restoreError.code || "unknown" });
    }
    throw error;
  } finally {
    client.release();
  }
  try { await purgeStagedFile(staged); }
  catch (error) {
    console.error("Could not purge a deleted announcement attachment.", { code: error.code || "unknown" });
  }
}

module.exports = { addAnnouncementAttachment, deleteAnnouncementAttachment };
