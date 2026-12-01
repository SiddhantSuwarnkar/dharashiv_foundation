const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH"]);

function createIdempotencyMiddleware({ ttlMs = 15 * 60 * 1000, maxEntries = 2000 } = {}) {
  const store = new Map();

  function pruneExpired(now) {
    for (const [key, entry] of store.entries()) {
      if (entry.expiresAt <= now) {
        store.delete(key);
      }
    }
    while (store.size > maxEntries) {
      const oldestKey = store.keys().next().value;
      if (!oldestKey) break;
      store.delete(oldestKey);
    }
  }

  return function idempotencyMiddleware(req, res, next) {
    if (!MUTATING_METHODS.has(req.method)) return next();

    const rawKey = req.get("idempotency-key");
    if (rawKey === undefined) return next();

    const trimmed = String(rawKey).trim();
    if (!trimmed || trimmed.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(trimmed)) {
      return res.status(400).json({
        error: {
          code: "invalid_idempotency_key",
          message: "Idempotency-Key header must be 1-128 safe characters.",
        },
      });
    }

    const now = Date.now();
    pruneExpired(now);

    const actorScope = req.user?.localUserId || req.user?.id || req.ip || "anon";
    const cacheKey = `${actorScope}:${req.method}:${req.originalUrl}:${trimmed}`;
    const existing = store.get(cacheKey);

    if (existing) {
      if (existing.state === "in_progress") {
        return res.status(409).json({
          error: {
            code: "idempotency_conflict",
            message: "A request with this Idempotency-Key is currently in progress.",
          },
        });
      }
      if (existing.expiresAt > now) {
        res.set("Idempotency-Replayed", "true");
        return res.status(existing.statusCode).json(existing.body);
      }
      store.delete(cacheKey);
    }

    store.set(cacheKey, { state: "in_progress", expiresAt: now + 60_000 });

    const originalJson = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode >= 500) {
        store.delete(cacheKey);
      } else {
        store.set(cacheKey, {
          state: "completed",
          statusCode: res.statusCode,
          body,
          expiresAt: Date.now() + ttlMs,
        });
      }
      return originalJson(body);
    };

    res.on("close", () => {
      const entry = store.get(cacheKey);
      if (entry && entry.state === "in_progress" && !res.writableEnded) {
        store.delete(cacheKey);
      }
    });

    return next();
  };
}

module.exports = { createIdempotencyMiddleware };
