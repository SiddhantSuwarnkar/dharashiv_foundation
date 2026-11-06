const { HttpError } = require("../lib/errors");
const { pagination, paginated, queryText, uuid } = require("../lib/validation");

function assertActiveMember(account, userId, { missingIsNotFound = false } = {}) {
  const member = account && account.id === userId &&
    account.role === "GENERAL_MEMBER" && account.status === "ACTIVE";
  if (!member) {
    if (missingIsNotFound) {
      throw new HttpError(404, "member_not_found", "Eligible member not found.");
    }
    throw new HttpError(403, "connection_member_required", "Only active general members can manage connections.");
  }
}

async function discoverMembers(pool, userId, query) {
  const localUserId = uuid(userId, "userId");
  const { page, limit, offset } = pagination(query);
  const search = queryText(query, "search");
  const values = [localUserId];
  const filters = [
    "u.id <> $1",
    "u.role = 'GENERAL_MEMBER'",
    "u.status = 'ACTIVE'",
  ];
  if (search) {
    values.push(`%${search}%`);
    filters.push(`p.full_name ILIKE $${values.length}`);
  }
  const where = `WHERE ${filters.join(" AND ")}`;
  const [records, count] = await Promise.all([
    pool.query(
      `SELECT u.id AS member_id,p.full_name,
              CASE
                WHEN c.status='ACCEPTED' THEN 'CONNECTED'
                WHEN c.status='PENDING' AND c.requester_id=$1 THEN 'OUTGOING_PENDING'
                WHEN c.status='PENDING' THEN 'INCOMING_PENDING'
                ELSE NULL
              END AS connection_status
         FROM users u
         JOIN profiles p ON p.id=u.id
         LEFT JOIN connections c
           ON LEAST(c.requester_id,c.recipient_id)=LEAST(u.id,$1::uuid)
          AND GREATEST(c.requester_id,c.recipient_id)=GREATEST(u.id,$1::uuid)
          AND c.status IN ('PENDING','ACCEPTED')
        ${where}
        ORDER BY p.full_name ASC,u.id ASC
        LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, limit, offset]
    ),
    pool.query(
      `SELECT COUNT(*)::int AS total
         FROM users u JOIN profiles p ON p.id=u.id ${where}`,
      values
    ),
  ]);
  return paginated(records.rows, count.rows[0].total, page, limit);
}

async function listConnections(pool, userId, kind, query = {}) {
  const localUserId = uuid(userId, "userId");
  const { page, limit, offset } = pagination(query);
  let filter;
  let memberId;
  if (kind === "incoming") {
    filter = "c.recipient_id=$1 AND c.status='PENDING'";
    memberId = "c.requester_id";
  } else if (kind === "outgoing") {
    filter = "c.requester_id=$1 AND c.status='PENDING'";
    memberId = "c.recipient_id";
  } else if (kind === "accepted") {
    filter = "c.status='ACCEPTED' AND (c.requester_id=$1 OR c.recipient_id=$1)";
    memberId = "CASE WHEN c.requester_id=$1 THEN c.recipient_id ELSE c.requester_id END";
  } else {
    throw new Error("Unsupported connection list.");
  }

  const from = `FROM connections c
    JOIN users member ON member.id=${memberId}
      AND member.role='GENERAL_MEMBER' AND member.status='ACTIVE'
    JOIN profiles p ON p.id=member.id`;
  const [records, count] = await Promise.all([
    pool.query(
      `SELECT c.id,c.status,c.created_at,c.updated_at,
              member.id AS member_id,p.full_name AS member_name
         ${from}
        WHERE ${filter}
        ORDER BY c.updated_at DESC,c.id ASC
        LIMIT $2 OFFSET $3`,
      [localUserId, limit, offset]
    ),
    pool.query(`SELECT COUNT(*)::int AS total ${from} WHERE ${filter}`, [localUserId]),
  ]);
  return paginated(records.rows, count.rows[0].total, page, limit);
}

async function withConnectionTransaction(pool, action) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await action(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Connection transaction rollback failed.", { code: rollbackError.code || "unknown" });
    }
    throw error;
  } finally {
    client.release();
  }
}

async function lockMembers(client, userIds) {
  const { rows } = await client.query(
    `SELECT id,role,status
       FROM users
      WHERE id=ANY($1::uuid[])
      ORDER BY id
      FOR UPDATE`,
    [userIds]
  );
  return rows;
}

async function createRequest(pool, requesterId, recipientId) {
  const requester = uuid(requesterId, "requesterId");
  const recipient = uuid(recipientId, "memberId");
  if (requester === recipient) {
    throw new HttpError(400, "self_connection", "You cannot send a connection request to yourself.");
  }

  try {
    return await withConnectionTransaction(pool, async (client) => {
      const accounts = await lockMembers(client, [requester, recipient]);
      const requesterAccount = accounts.find((account) => account.id === requester);
      assertActiveMember(requesterAccount, requester);
      const recipientAccount = accounts.find((account) => account.id === recipient);
      assertActiveMember(recipientAccount, recipient, { missingIsNotFound: true });

      const { rows: profiles } = await client.query(
        "SELECT id FROM profiles WHERE id=$1",
        [recipient]
      );
      if (!profiles[0]) {
        throw new HttpError(404, "member_not_found", "Eligible member not found.");
      }

      const { rows: existing } = await client.query(
        `SELECT id,status FROM connections
          WHERE (requester_id=$1 AND recipient_id=$2)
             OR (requester_id=$2 AND recipient_id=$1)
          FOR UPDATE`,
        [requester, recipient]
      );
      if (existing[0]?.status === "PENDING") {
        throw new HttpError(409, "connection_request_pending", "A connection request already exists for this member.");
      }
      if (existing[0]?.status === "ACCEPTED") {
        throw new HttpError(409, "already_connected", "You are already connected to this member.");
      }
      if (existing[0]) {
        const { rows } = await client.query(
          `UPDATE connections
              SET requester_id=$1,recipient_id=$2,status='PENDING',
                  created_at=NOW(),updated_at=NOW()
            WHERE id=$3
            RETURNING id,status,created_at,updated_at`,
          [requester, recipient, existing[0].id]
        );
        return rows[0];
      }

      const { rows } = await client.query(
        `INSERT INTO connections (requester_id,recipient_id)
         VALUES ($1,$2)
         RETURNING id,status,created_at,updated_at`,
        [requester, recipient]
      );
      return rows[0];
    });
  } catch (error) {
    if (error.code === "23505") {
      throw new HttpError(409, "connection_request_conflict", "A connection request already exists for this member.");
    }
    if (error.code === "23503") {
      throw new HttpError(404, "member_not_found", "Eligible member not found.");
    }
    throw error;
  }
}

async function transitionRequest(pool, userId, connectionId, action) {
  const actorId = uuid(userId, "userId");
  const id = uuid(connectionId, "connectionId");
  const transition = {
    accept: { participant: "recipient_id", from: "PENDING", to: "ACCEPTED" },
    reject: { participant: "recipient_id", from: "PENDING", to: "REJECTED" },
    cancel: { participant: "requester_id", from: "PENDING", to: "CANCELLED" },
    remove: { participant: "either", from: "ACCEPTED", to: "CANCELLED" },
  }[action];
  if (!transition) throw new Error("Unsupported connection action.");

  return withConnectionTransaction(pool, async (client) => {
    const { rows: initial } = await client.query(
      "SELECT requester_id,recipient_id FROM connections WHERE id=$1",
      [id]
    );
    if (!initial[0]) throw new HttpError(404, "connection_not_found", "Connection request not found.");
    if (transition.participant === "either") {
      if (![initial[0].requester_id, initial[0].recipient_id].includes(actorId)) {
        throw new HttpError(403, "connection_participant_required", "Only connection participants can remove this connection.");
      }
    } else if (initial[0][transition.participant] !== actorId) {
      throw new HttpError(403, "connection_participant_required", "You are not allowed to perform this action.");
    }

    const accounts = await lockMembers(client, [initial[0].requester_id, initial[0].recipient_id]);
    assertActiveMember(accounts.find((account) => account.id === actorId), actorId);

    const { rows } = await client.query(
      `SELECT id,requester_id,recipient_id,status
         FROM connections WHERE id=$1 FOR UPDATE`,
      [id]
    );
    const connection = rows[0];
    if (!connection) throw new HttpError(404, "connection_not_found", "Connection request not found.");
    if (transition.participant === "either") {
      if (![connection.requester_id, connection.recipient_id].includes(actorId)) {
        throw new HttpError(403, "connection_participant_required", "Only connection participants can remove this connection.");
      }
    } else if (connection[transition.participant] !== actorId) {
      throw new HttpError(403, "connection_participant_required", "You are not allowed to perform this action.");
    }
    if (connection.status !== transition.from) {
      throw new HttpError(409, "invalid_connection_state", "This connection is no longer in a state that allows this action.");
    }
    if (action === "accept") {
      const activeParticipants = accounts.filter((account) =>
        account.role === "GENERAL_MEMBER" && account.status === "ACTIVE"
      );
      if (activeParticipants.length !== 2) {
        throw new HttpError(409, "member_not_active", "Both members must have active accounts to accept a connection.");
      }
    }

    const { rows: updated } = await client.query(
      `UPDATE connections SET status=$1,updated_at=NOW()
        WHERE id=$2
        RETURNING id,status,created_at,updated_at`,
      [transition.to, id]
    );
    return updated[0];
  });
}

module.exports = {
  createRequest,
  discoverMembers,
  listConnections,
  transitionRequest,
};
