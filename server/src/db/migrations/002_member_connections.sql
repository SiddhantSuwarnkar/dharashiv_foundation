BEGIN;

CREATE TABLE connections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    requester_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT connections_not_self CHECK (requester_id <> recipient_id)
);

CREATE UNIQUE INDEX connections_user_pair_unique_idx
    ON connections (LEAST(requester_id, recipient_id), GREATEST(requester_id, recipient_id));
CREATE INDEX connections_requester_status_updated_idx
    ON connections (requester_id, status, updated_at DESC);
CREATE INDEX connections_recipient_status_updated_idx
    ON connections (recipient_id, status, updated_at DESC);

COMMIT;
