const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { after, test } = require("node:test");
const express = require("express");
const { pool } = require("../src/config/db");
const { createAuthenticateUser, createAuthorizationMiddleware } = require("../src/middleware/auth");
const connectionRoutes = require("../src/routes/connections");
const handleError = require("../src/middleware/error-handler");

after(async () => {
  await pool.end();
});

test("connection HTTP API enforces lifecycle, privacy, eligibility, and concurrent uniqueness", async (context) => {
  const accounts = {
    alice: { id: randomUUID(), supabaseUid: randomUUID(), role: "GENERAL_MEMBER", status: "ACTIVE", name: "Alice Connection" },
    bob: { id: randomUUID(), supabaseUid: randomUUID(), role: "GENERAL_MEMBER", status: "ACTIVE", name: "Bob Connection" },
    carol: { id: randomUUID(), supabaseUid: randomUUID(), role: "GENERAL_MEMBER", status: "ACTIVE", name: "Carol Connection" },
    admin: { id: randomUUID(), supabaseUid: randomUUID(), role: "SYSTEM_ADMIN", status: "ACTIVE", name: "Hidden Administrator" },
    inactive: { id: randomUUID(), supabaseUid: randomUUID(), role: "GENERAL_MEMBER", status: "SUSPENDED", name: "Hidden Inactive Member" },
  };
  const accountList = Object.values(accounts);
  await pool.query(
    `INSERT INTO users (id,supabase_uid,role,status)
     VALUES ${accountList.map((_, index) =>
    `($${index * 2 + 1},$${index * 2 + 2},'${accountList[index].role}','${accountList[index].status}')`
  ).join(",")}`,
    accountList.flatMap((account) => [account.id, account.supabaseUid])
  );
  await pool.query(
    `INSERT INTO profiles
       (id,registration_category,full_name,village,taluka,district,current_city,date_of_birth,
        gender,whatsapp_mobile,calling_mobile,email)
     VALUES ${accountList.map((_, index) =>
    `($${index + 1},'other',$${index + accountList.length + 1},'Test village','Test taluka',
      'Test district','Test city','1990-01-01','Unspecified','0000000000','0000000000',
      'connection-test-${index}@example.invalid')`
  ).join(",")}`,
    [...accountList.map((account) => account.id), ...accountList.map((account) => account.name)]
  );

  const tokenToIdentity = new Map(
    Object.entries(accounts).map(([name, account]) => [`connection-${name}-test-token`, account.supabaseUid])
  );
  const supabase = {
    auth: {
      async getUser(token) {
        const id = tokenToIdentity.get(token);
        return id
          ? { data: { user: { id, email: "connection-test@example.invalid" } }, error: null }
          : { data: { user: null }, error: new Error("Invalid test token.") };
      },
    },
  };
  const app = express();
  app.locals.databasePool = pool;
  app.use(express.json());
  app.use(createAuthenticateUser(supabase));
  app.use(createAuthorizationMiddleware(pool).requireActiveAccount);
  app.use("/api/connections", connectionRoutes);
  app.use(handleError);

  const server = app.listen(0, "127.0.0.1");
  context.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once("listening", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const headers = (account) => ({ Authorization: `Bearer connection-${account}-test-token` });
  const request = (account, method, body) => ({
    method,
    headers: { ...headers(account), "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  try {
    let response = await fetch(`${origin}/api/connections/members?search=Bob`, {
      headers: headers("alice"),
    });
    assert.equal(response.status, 200);
    let listing = await response.json();
    assert.equal(listing.pagination.total, 1);
    assert.equal(listing.data[0].full_name, accounts.bob.name);
    assert.deepEqual(
      Object.keys(listing.data[0]).sort(),
      ["connection_status", "full_name", "member_id"].sort()
    );

    response = await fetch(`${origin}/api/connections/members`, { headers: headers("alice") });
    listing = await response.json();
    const discoveredIds = listing.data.map((member) => member.member_id);
    assert.ok(!discoveredIds.includes(accounts.alice.id));
    assert.ok(!discoveredIds.includes(accounts.admin.id));
    assert.ok(!discoveredIds.includes(accounts.inactive.id));
    assert.ok(listing.data.every((member) =>
      !Object.hasOwn(member, "email") &&
      !Object.hasOwn(member, "whatsapp_mobile") &&
      !Object.hasOwn(member, "calling_mobile")
    ));

    response = await fetch(`${origin}/api/connections/requests`, request("alice", "POST", {
      memberId: accounts.alice.id,
    }));
    assert.equal(response.status, 400);
    response = await fetch(`${origin}/api/connections/requests`, request("alice", "POST", {}));
    assert.equal(response.status, 400);
    response = await fetch(`${origin}/api/connections/requests`, request("alice", "POST", {
      memberId: accounts.admin.id,
    }));
    assert.equal(response.status, 404);
    response = await fetch(`${origin}/api/connections/requests`, request("alice", "POST", {
      memberId: accounts.inactive.id,
    }));
    assert.equal(response.status, 404);

    response = await fetch(`${origin}/api/connections/requests`, request("alice", "POST", {
      memberId: accounts.bob.id,
    }));
    assert.equal(response.status, 201);
    let connection = (await response.json()).data;
    const aliceBobId = connection.id;
    assert.equal(connection.status, "PENDING");

    response = await fetch(`${origin}/api/connections/requests`, request("alice", "POST", {
      memberId: accounts.bob.id,
    }));
    assert.equal(response.status, 409);
    response = await fetch(`${origin}/api/connections/requests`, request("bob", "POST", {
      memberId: accounts.alice.id,
    }));
    assert.equal(response.status, 409);

    response = await fetch(`${origin}/api/connections/requests/incoming`, {
      headers: headers("bob"),
    });
    listing = await response.json();
    assert.equal(listing.data[0].member_name, accounts.alice.name);
    response = await fetch(`${origin}/api/connections/requests/outgoing`, {
      headers: headers("alice"),
    });
    listing = await response.json();
    assert.equal(listing.data[0].id, aliceBobId);

    response = await fetch(`${origin}/api/connections/requests/${aliceBobId}/accept`, request("carol", "PATCH"));
    assert.equal(response.status, 403);
    response = await fetch(`${origin}/api/connections/requests/${aliceBobId}/reject`, request("carol", "PATCH"));
    assert.equal(response.status, 403);
    response = await fetch(`${origin}/api/connections/requests/${aliceBobId}`, request("bob", "DELETE"));
    assert.equal(response.status, 403);
    response = await fetch(`${origin}/api/connections/requests/${aliceBobId}/reject`, request("bob", "PATCH"));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.status, "REJECTED");

    response = await fetch(`${origin}/api/connections/requests`, request("bob", "POST", {
      memberId: accounts.alice.id,
    }));
    assert.equal(response.status, 201);
    connection = (await response.json()).data;
    assert.equal(connection.id, aliceBobId);
    response = await fetch(`${origin}/api/connections/requests/${aliceBobId}/accept`, request("alice", "PATCH"));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.status, "ACCEPTED");
    response = await fetch(`${origin}/api/connections/requests`, request("alice", "POST", {
      memberId: accounts.bob.id,
    }));
    assert.equal(response.status, 409);
    response = await fetch(`${origin}/api/connections/requests/${aliceBobId}/reject`, request("alice", "PATCH"));
    assert.equal(response.status, 409);

    response = await fetch(`${origin}/api/connections/members`, { headers: headers("alice") });
    listing = await response.json();
    assert.equal(listing.data.find((member) => member.member_id === accounts.bob.id).connection_status, "CONNECTED");

    const concurrentSends = await Promise.all([
      fetch(`${origin}/api/connections/requests`, request("carol", "POST", { memberId: accounts.bob.id })),
      fetch(`${origin}/api/connections/requests`, request("carol", "POST", { memberId: accounts.bob.id })),
    ]);
    assert.deepEqual(concurrentSends.map((result) => result.status).sort(), [201, 409]);
    const concurrentBody = await Promise.all(concurrentSends.map((result) => result.json()));
    const carolBobId = concurrentBody.find((body) => body.data)?.data.id;
    const pairRows = await pool.query(
      `SELECT id FROM connections
        WHERE LEAST(requester_id,recipient_id)=LEAST($1::uuid,$2::uuid)
          AND GREATEST(requester_id,recipient_id)=GREATEST($1::uuid,$2::uuid)`,
      [accounts.carol.id, accounts.bob.id]
    );
    assert.equal(pairRows.rowCount, 1);
    assert.equal(pairRows.rows[0].id, carolBobId);

    response = await fetch(`${origin}/api/connections/requests/outgoing`, {
      headers: headers("carol"),
    });
    listing = await response.json();
    assert.ok(listing.data.some((item) => item.id === carolBobId));
    response = await fetch(`${origin}/api/connections/requests/${carolBobId}`, request("carol", "DELETE"));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.status, "CANCELLED");
    response = await fetch(`${origin}/api/connections/requests/${carolBobId}`, request("carol", "DELETE"));
    assert.equal(response.status, 409);
    response = await fetch(`${origin}/api/connections/requests`, request("carol", "POST", {
      memberId: accounts.bob.id,
    }));
    assert.equal(response.status, 201);
    assert.equal((await response.json()).data.id, carolBobId);

    response = await fetch(`${origin}/api/connections/requests`, request("carol", "POST", {
      memberId: accounts.alice.id,
    }));
    assert.equal(response.status, 201);
    const carolAlice = (await response.json()).data;
    response = await fetch(`${origin}/api/connections/requests/${carolAlice.id}/accept`, request("alice", "PATCH"));
    assert.equal(response.status, 200);
    response = await fetch(`${origin}/api/connections/accepted`, { headers: headers("alice") });
    listing = await response.json();
    assert.ok(listing.data.some((item) => item.id === carolAlice.id));

    response = await fetch(`${origin}/api/connections/accepted/${carolAlice.id}`, request("bob", "DELETE"));
    assert.equal(response.status, 403);
    response = await fetch(`${origin}/api/connections/accepted/${carolAlice.id}`, request("carol", "DELETE"));
    assert.equal(response.status, 204);
    response = await fetch(`${origin}/api/connections/accepted/${carolAlice.id}`, request("carol", "DELETE"));
    assert.equal(response.status, 409);
    const removed = await pool.query("SELECT status FROM connections WHERE id=$1", [carolAlice.id]);
    assert.equal(removed.rows[0].status, "CANCELLED");

    response = await fetch(`${origin}/api/connections/members`, { headers: headers("admin") });
    assert.equal(response.status, 403);
    response = await fetch(`${origin}/api/connections/members`, { headers: headers("inactive") });
    assert.equal(response.status, 403);
  } finally {
    await pool.query("DELETE FROM profiles WHERE id=ANY($1::uuid[])", [accountList.map((account) => account.id)]);
    await pool.query("DELETE FROM users WHERE id=ANY($1::uuid[])", [accountList.map((account) => account.id)]);
  }
});
