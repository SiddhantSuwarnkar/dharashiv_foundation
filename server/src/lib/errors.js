class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function assert(condition, status, code, message) {
  if (!condition) throw new HttpError(status, code, message);
}

function handleError(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) {
    console.warn(`[API ${error.status}] ${req.method} ${req.originalUrl || req.url}:`, error.code, "-", error.message, "Body:", req.body);
    return res.status(error.status).json({
      error: { code: error.code, message: error.message },
    });
  }
  if (error?.name === "MulterError") {
    const tooLarge = error.code === "LIMIT_FILE_SIZE";
    return res.status(tooLarge ? 413 : 400).json({
      error: {
        code: tooLarge ? "file_too_large" : "invalid_upload",
        message: tooLarge ? "The uploaded file exceeds the allowed size." : "The uploaded file is invalid.",
      },
    });
  }
  if (error?.type === "entity.too.large") {
    return res.status(413).json({
      error: { code: "request_too_large", message: "The request body is too large." },
    });
  }
  if (error?.type === "entity.parse.failed") {
    return res.status(400).json({
      error: { code: "invalid_json", message: "The request body must be valid JSON." },
    });
  }
  console.error("Unhandled API request failure.", {
    method: req.method,
    path: req.path,
    code: error?.code || "unknown",
    name: error?.name || "Error",
  });
  return res.status(500).json({
    error: { code: "internal_error", message: "An unexpected error occurred." },
  });
}

module.exports = { HttpError, assert, handleError };
