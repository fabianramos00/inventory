-- +goose Up
-- Client-level payment events. One row per POST /sales/clients/{id}/payments;
-- its allocations are the sale_payments rows that carry client_payment_id.
-- Rows are immutable: no updated_at, no edit path (ADR-0027).
-- No backfill: legacy sale_payments rows keep client_payment_id NULL.

CREATE TABLE client_payments (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id      INTEGER NOT NULL,
    amount         INTEGER NOT NULL,
    payment_method TEXT NOT NULL,
    paid_at        TEXT NOT NULL,
    reference      TEXT,
    note           TEXT,
    created_at     TEXT NOT NULL,
    created_by_id  INTEGER NOT NULL,
    CONSTRAINT ck_client_payments_amount_positive CHECK (amount > 0),
    CONSTRAINT ck_client_payments_amount_range
        CHECK (amount <= 999999999999),
    CONSTRAINT ck_client_payments_method
        CHECK (payment_method IN ('CASH', 'CREDIT', 'DEBIT')),
    CONSTRAINT ck_client_payments_paid_at_format CHECK (length(paid_at) = 30),
    CONSTRAINT ck_client_payments_reference_length
        CHECK (reference IS NULL OR length(reference) <= 255),
    CONSTRAINT ck_client_payments_note_length
        CHECK (note IS NULL OR length(note) <= 1000),
    CONSTRAINT ck_client_payments_created_at_format
        CHECK (length(created_at) = 30),
    CONSTRAINT client_payments_client_id_fkey
        FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE RESTRICT,
    CONSTRAINT client_payments_created_by_id_fkey
        FOREIGN KEY (created_by_id) REFERENCES users(id)
) STRICT;

-- Nullable: NULL means "not part of a client-level event" (opening payment,
-- per-sale payment, or a row written before 00005). RESTRICT, not CASCADE:
-- deleting an event must go through the service so every affected sale is
-- recomputed in the same transaction.
ALTER TABLE sale_payments
    ADD COLUMN client_payment_id INTEGER
    REFERENCES client_payments(id) ON DELETE RESTRICT;

CREATE INDEX ix_client_payments_client_id_created_at_id
    ON client_payments (client_id, created_at, id);

-- SQLite does not index FK child columns; without this, deleting an event
-- scans sale_payments and the allocation query joins on a full scan.
CREATE INDEX ix_sale_payments_client_payment_id
    ON sale_payments (client_payment_id);

-- Over-allocation and cross-client allocation are cross-row invariants that a
-- CHECK cannot express. Equality (sum = amount) is not checkable at insert
-- time because the parent exists before its legs, so it stays application-level
-- and is gated by the reconciliation query.
-- +goose StatementBegin
CREATE TRIGGER trg_sale_payments_allocation_insert
AFTER INSERT ON sale_payments
WHEN NEW.client_payment_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'client payment allocation exceeds payment amount')
    WHERE (SELECT SUM(amount) FROM sale_payments
            WHERE client_payment_id = NEW.client_payment_id)
        > (SELECT amount FROM client_payments WHERE id = NEW.client_payment_id);

    SELECT RAISE(ABORT, 'client payment allocation belongs to another client')
    WHERE (SELECT client_id FROM sales WHERE id = NEW.sale_id)
       IS NOT (SELECT client_id FROM client_payments WHERE id = NEW.client_payment_id);
END;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE TRIGGER trg_sale_payments_allocation_update
AFTER UPDATE OF amount, client_payment_id, sale_id ON sale_payments
WHEN NEW.client_payment_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'client payment allocation exceeds payment amount')
    WHERE (SELECT SUM(amount) FROM sale_payments
            WHERE client_payment_id = NEW.client_payment_id)
        > (SELECT amount FROM client_payments WHERE id = NEW.client_payment_id);

    SELECT RAISE(ABORT, 'client payment allocation belongs to another client')
    WHERE (SELECT client_id FROM sales WHERE id = NEW.sale_id)
       IS NOT (SELECT client_id FROM client_payments WHERE id = NEW.client_payment_id);
END;
-- +goose StatementEnd

-- Append-only pins. A linked allocation cannot be edited or removed on its
-- own, and a sale delete cannot silently shred one leg of an event.
-- +goose StatementBegin
CREATE TRIGGER trg_client_payments_no_update
BEFORE UPDATE ON client_payments
BEGIN
    SELECT RAISE(ABORT, 'client payments are append-only');
END;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE TRIGGER trg_client_payments_no_delete
BEFORE DELETE ON client_payments
BEGIN
    SELECT RAISE(ABORT, 'client payments are append-only');
END;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE TRIGGER trg_sale_payments_no_update_linked
BEFORE UPDATE ON sale_payments
WHEN OLD.client_payment_id IS NOT NULL OR NEW.client_payment_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'sale payment belongs to a client payment; it cannot be edited');
END;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE TRIGGER trg_sale_payments_no_delete_linked
BEFORE DELETE ON sale_payments
WHEN OLD.client_payment_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'sale payment belongs to a client payment; delete the client payment');
END;
-- +goose StatementEnd

-- +goose Down
-- Reverses 00005 exactly. The rebuild is required because SQLite cannot
-- DROP COLUMN a column that carries a foreign key constraint. No money is
-- lost: every allocation stays as a plain sale_payments row; only the
-- client-payment grouping is erased. Back up the database first.

DROP TRIGGER trg_sale_payments_no_delete_linked;
DROP TRIGGER trg_sale_payments_no_update_linked;
DROP TRIGGER trg_client_payments_no_delete;
DROP TRIGGER trg_client_payments_no_update;
DROP TRIGGER trg_sale_payments_allocation_update;
DROP TRIGGER trg_sale_payments_allocation_insert;

DROP INDEX ix_sale_payments_client_payment_id;
DROP INDEX ix_client_payments_client_id_created_at_id;

CREATE TABLE sale_payments_new (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id        INTEGER NOT NULL,
    amount         INTEGER NOT NULL,
    payment_method TEXT,
    created_at     TEXT NOT NULL,
    created_by_id  INTEGER,
    CONSTRAINT ck_sale_payments_amount_positive CHECK (amount > 0),
    CONSTRAINT ck_sale_payments_amount_range
        CHECK (amount <= 999999999999),
    CONSTRAINT ck_sale_payments_method
        CHECK (payment_method IS NULL
               OR payment_method IN ('CASH', 'CREDIT', 'DEBIT')),
    CONSTRAINT ck_sale_payments_created_at_format CHECK (length(created_at) = 30),
    CONSTRAINT sale_payments_sale_id_fkey
        FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
    CONSTRAINT sale_payments_created_by_id_fkey
        FOREIGN KEY (created_by_id) REFERENCES users(id)
) STRICT;

INSERT INTO sale_payments_new
    (id, sale_id, amount, payment_method, created_at, created_by_id)
SELECT id, sale_id, amount, payment_method, created_at, created_by_id
FROM sale_payments;

DROP TABLE sale_payments;
ALTER TABLE sale_payments_new RENAME TO sale_payments;

CREATE INDEX ix_sale_payments_sale_id_created_at_id
    ON sale_payments (sale_id, created_at, id);

DROP TABLE client_payments;
