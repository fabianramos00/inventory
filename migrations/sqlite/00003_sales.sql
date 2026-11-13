-- +goose Up
-- Baseline: clients, sales, sale items, and the sale payment ledger. The final
-- shape has no sales.payment_method; clients carry the derived debt cache as
-- integer cents.

CREATE TABLE clients (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at    TEXT NOT NULL,
    updated_at    TEXT,
    name          TEXT NOT NULL,
    identity_card TEXT,
    email         TEXT,
    phone         TEXT,
    debt_amount   INTEGER NOT NULL DEFAULT 0
                  CHECK (debt_amount >= 0 AND debt_amount <= 999999999999),
    CONSTRAINT clients_identity_card_key UNIQUE (identity_card),
    CONSTRAINT ck_clients_created_at_format CHECK (length(created_at) = 30),
    CONSTRAINT ck_clients_updated_at_format
        CHECK (updated_at IS NULL OR length(updated_at) = 30)
) STRICT;

CREATE TABLE sales (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at      TEXT NOT NULL,
    updated_at      TEXT,
    total_amount    INTEGER NOT NULL,
    amount_paid     INTEGER NOT NULL,
    payment_status  TEXT NOT NULL DEFAULT 'PENDING',
    created_by_id   INTEGER,
    delivery_status TEXT NOT NULL DEFAULT 'PENDING',
    client_id       INTEGER,
    CONSTRAINT ck_sales_created_at_format CHECK (length(created_at) = 30),
    CONSTRAINT ck_sales_updated_at_format
        CHECK (updated_at IS NULL OR length(updated_at) = 30),
    CONSTRAINT ck_sales_total_amount_nonnegative CHECK (total_amount >= 0),
    CONSTRAINT ck_sales_total_amount_range
        CHECK (total_amount <= 999999999999),
    CONSTRAINT ck_sales_amount_paid_range
        CHECK (amount_paid BETWEEN -999999999999 AND 999999999999),
    CONSTRAINT ck_sales_payment_status
        CHECK (payment_status IN ('PAID', 'PENDING', 'PARTIAL')),
    CONSTRAINT ck_sales_delivery_status
        CHECK (delivery_status IN ('PENDING', 'PARTIAL', 'DELIVERED')),
    CONSTRAINT fk_sales_client_id
        FOREIGN KEY (client_id) REFERENCES clients(id),
    CONSTRAINT sales_created_by_id_fkey
        FOREIGN KEY (created_by_id) REFERENCES users(id)
) STRICT;

CREATE INDEX ix_sales_created_at ON sales (created_at);
CREATE INDEX ix_sales_payment_status ON sales (payment_status);
CREATE INDEX ix_sales_delivery_status ON sales (delivery_status);
CREATE INDEX ix_sales_client_id ON sales (client_id);
CREATE INDEX ix_sales_created_by_id ON sales (created_by_id);

CREATE TABLE sale_items (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id            INTEGER NOT NULL,
    product_id         INTEGER NOT NULL,
    quantity           INTEGER NOT NULL,
    unit_price         INTEGER NOT NULL,
    subtotal           INTEGER NOT NULL,
    delivered_quantity INTEGER NOT NULL,
    CONSTRAINT ck_sale_items_quantity_positive CHECK (quantity > 0),
    CONSTRAINT ck_sale_items_unit_price_range
        CHECK (unit_price BETWEEN -999999999999 AND 999999999999),
    CONSTRAINT ck_sale_items_subtotal_range
        CHECK (subtotal BETWEEN -999999999999 AND 999999999999),
    CONSTRAINT ck_sale_items_delivered_valid
        CHECK (delivered_quantity >= 0 AND delivered_quantity <= quantity),
    CONSTRAINT sale_items_sale_id_fkey
        FOREIGN KEY (sale_id) REFERENCES sales(id),
    CONSTRAINT sale_items_product_id_fkey
        FOREIGN KEY (product_id) REFERENCES products(id)
) STRICT;

CREATE INDEX ix_sale_items_sale_id ON sale_items (sale_id);
CREATE INDEX ix_sale_items_product_id ON sale_items (product_id);

CREATE TABLE sale_payments (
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

CREATE INDEX ix_sale_payments_sale_id_created_at_id
    ON sale_payments (sale_id, created_at, id);

-- +goose Down
DROP INDEX ix_sale_payments_sale_id_created_at_id;
DROP INDEX ix_sale_items_product_id;
DROP INDEX ix_sale_items_sale_id;
DROP INDEX ix_sales_created_by_id;
DROP INDEX ix_sales_client_id;
DROP INDEX ix_sales_delivery_status;
DROP INDEX ix_sales_payment_status;
DROP INDEX ix_sales_created_at;
-- Reverse creation order; children before the tables they reference.
DROP TABLE sale_payments;
DROP TABLE sale_items;
DROP TABLE sales;
DROP TABLE clients;
