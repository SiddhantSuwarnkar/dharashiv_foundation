const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { HttpError } = require("../lib/errors");

if (process.env.NODE_ENV === "production" &&
    (!process.env.FILE_STORAGE_DIR || !path.isAbsolute(process.env.FILE_STORAGE_DIR))) {
  throw new Error("Production requires FILE_STORAGE_DIR to be an absolute private directory path.");
}

const storageRoot = path.resolve(
  process.env.FILE_STORAGE_DIR || path.resolve(__dirname, "../../storage")
);
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const allowedTypes = new Map([
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
  ["application/pdf", ".pdf"],
  ["application/msword", ".doc"],
  ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".docx"],
  ["application/vnd.ms-powerpoint", ".ppt"],
  ["application/vnd.openxmlformats-officedocument.presentationml.presentation", ".pptx"],
]);

function detectMime(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (buffer.length >= 5 && buffer.toString("ascii", 0, 5) === "%PDF-") return "application/pdf";
  if (buffer.length >= 8 && buffer.readUInt32LE(0) === 0xe011cfd0 && buffer.readUInt32LE(4) === 0xe11ab1a1) return "application/msword";
  if (buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && [3, 5, 7].includes(buffer[2]) && [4, 6, 8].includes(buffer[3])) {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }
  if (buffer.length >= 4 && buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0) {
    return "application/vnd.ms-powerpoint";
  }
  return null;
}

function getAllowedTypes(kind) {
  if (kind === "profile-image") return new Set(["image/jpeg", "image/png", "image/webp"]);
  if (kind === "job-resume") return new Set([
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ]);
  if (kind === "announcement-attachment") return new Set([
    "image/jpeg", "image/png", "image/webp", "application/pdf",
  ]);
  if (kind === "event-banner") return new Set(["image/jpeg", "image/png", "image/webp"]);
  throw new HttpError(400, "invalid_upload_type", "This upload type is not supported.");
}

function validateUpload(file, kind) {
  if (!Buffer.isBuffer(file?.buffer) || !file.buffer.length) {
    throw new HttpError(400, "file_required", "A file is required.");
  }
  if (file.buffer.length > MAX_FILE_SIZE || file.size !== file.buffer.length) {
    throw new HttpError(413, "file_too_large", "Files must be 5 MB or smaller.");
  }
  const actualMime = detectMime(file.buffer);
  if (!actualMime || actualMime !== file.mimetype || !getAllowedTypes(kind).has(actualMime)) {
    throw new HttpError(415, "unsupported_file_type", "The file content does not match an allowed file type.");
  }
  return { mimeType: actualMime, extension: allowedTypes.get(actualMime) };
}

function safeStoragePath(storagePath, allowPendingDelete = false) {
  if (typeof storagePath !== "string" || !storagePath || path.isAbsolute(storagePath)) {
    throw new HttpError(404, "file_not_found", "File not found.");
  }
  const resolved = path.resolve(storageRoot, storagePath);
  const relative = path.relative(storageRoot, resolved);
  const firstSegment = relative.split(path.sep)[0];
  if (!relative || relative === ".." || relative.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relative) || (!allowPendingDelete && firstSegment.startsWith(".pending-delete"))) {
    throw new HttpError(404, "file_not_found", "File not found.");
  }
  return resolved;
}

async function writeUpload(file, kind) {
  const detected = validateUpload(file, kind);
  await fs.mkdir(storageRoot, { recursive: true, mode: 0o700 });
  await fs.chmod(storageRoot, 0o700);
  const filename = `${crypto.randomUUID()}${detected.extension}`;
  const storagePath = filename;
  const resolved = safeStoragePath(storagePath);
  let handle;
  try {
    handle = await fs.open(resolved, "wx", 0o600);
    await handle.writeFile(file.buffer);
    await handle.close();
  } catch (error) {
    if (handle) {
      try { await handle.close(); }
      catch (closeError) {
        console.error("Could not close a failed file upload.", { code: closeError.code || "unknown" });
      }
      try { await fs.unlink(resolved); }
      catch (cleanupError) {
        if (cleanupError.code !== "ENOENT") {
          console.error("Could not clean up a failed file upload.", { code: cleanupError.code || "unknown" });
        }
      }
    }
    throw error;
  }
  return {
    storagePath,
    mimeType: detected.mimeType,
    sizeBytes: file.buffer.length,
    originalName: path.basename(String(file.originalname || "upload").replace(/\\/g, "/"))
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .slice(0, 255) || "upload",
  };
}

async function stageStoredFile(storagePath) {
  const source = safeStoragePath(storagePath);
  try {
    const stat = await fs.lstat(source);
    if (!stat.isFile() || stat.isSymbolicLink()) {
      throw new HttpError(404, "file_not_found", "File not found.");
    }
    const pendingPath = `.pending-delete-${crypto.randomUUID()}`;
    await fs.rename(source, safeStoragePath(pendingPath, true));
    return { originalPath: storagePath, pendingPath };
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

async function restoreStagedFile(stagedFile) {
  if (!stagedFile) return;
  await fs.rename(
    safeStoragePath(stagedFile.pendingPath, true),
    safeStoragePath(stagedFile.originalPath)
  );
}

async function purgeStagedFile(stagedFile) {
  if (!stagedFile) return;
  try {
    await fs.unlink(safeStoragePath(stagedFile.pendingPath, true));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

async function removeStoredFile(storagePath) {
  await purgeStagedFile(await stageStoredFile(storagePath));
}

async function readStoredFile(storagePath) {
  const resolved = safeStoragePath(storagePath);
  let stat;
  try {
    stat = await fs.lstat(resolved);
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new HttpError(404, "file_not_found", "File not found.");
    }
    throw error;
  }
  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw new HttpError(404, "file_not_found", "File not found.");
  }
  return fs.readFile(resolved);
}

module.exports = {
  MAX_FILE_SIZE,
  detectMime,
  purgeStagedFile,
  readStoredFile,
  removeStoredFile,
  restoreStagedFile,
  stageStoredFile,
  storageRoot,
  validateUpload,
  writeUpload,
};
