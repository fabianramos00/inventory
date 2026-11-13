-- +goose Up
-- Baseline: catalog tables, products, and price history.

CREATE TABLE categories (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    description TEXT,
    code        TEXT,
    CONSTRAINT categories_name_key UNIQUE (name),
    CONSTRAINT ck_categories_name_len CHECK (length(name) <= 150),
    CONSTRAINT ck_categories_description_len
        CHECK (description IS NULL OR length(description) <= 500),
    CONSTRAINT ck_categories_code_len
        CHECK (code IS NULL OR length(code) <= 10)
) STRICT;

CREATE UNIQUE INDEX ix_categories_code ON categories (code);

CREATE TABLE materials (
    id   INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    CONSTRAINT materials_name_key UNIQUE (name),
    CONSTRAINT ck_materials_name_len CHECK (length(name) <= 150)
) STRICT;

CREATE TABLE brands (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    name     TEXT NOT NULL,
    logo_url TEXT,
    CONSTRAINT brands_name_key UNIQUE (name),
    CONSTRAINT ck_brands_name_len CHECK (length(name) <= 150),
    CONSTRAINT ck_brands_logo_url_len
        CHECK (logo_url IS NULL OR length(logo_url) <= 255)
) STRICT;

CREATE TABLE measurement_units (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    name         TEXT NOT NULL,
    abbreviation TEXT NOT NULL,
    CONSTRAINT measurement_units_name_key UNIQUE (name),
    CONSTRAINT measurement_units_abbreviation_key UNIQUE (abbreviation),
    CONSTRAINT ck_measurement_units_name_len CHECK (length(name) <= 150),
    CONSTRAINT ck_measurement_units_abbreviation_len
        CHECK (length(abbreviation) <= 5)
) STRICT;

CREATE TABLE products (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    sku                 TEXT NOT NULL,
    name                TEXT NOT NULL,
    size_value          TEXT,
    measurement_unit_id INTEGER,
    price               INTEGER NOT NULL,
    cost                INTEGER NOT NULL,
    stock_quantity      INTEGER NOT NULL,
    low_stock_threshold INTEGER NOT NULL,
    brand_id            INTEGER,
    category_id         INTEGER,
    material_id         INTEGER,
    CONSTRAINT ck_products_sku_len CHECK (length(sku) <= 100),
    CONSTRAINT ck_products_name_len CHECK (length(name) <= 150),
    CONSTRAINT ck_products_size_value_len
        CHECK (size_value IS NULL OR length(size_value) <= 20),
    CONSTRAINT ck_products_price_positive CHECK (price > 0),
    CONSTRAINT ck_products_price_range CHECK (price <= 999999999999),
    CONSTRAINT ck_products_cost_positive CHECK (cost > 0),
    CONSTRAINT ck_products_cost_range CHECK (cost <= 999999999999),
    CONSTRAINT ck_products_stock_nonnegative CHECK (stock_quantity >= 0),
    CONSTRAINT ck_products_low_stock_threshold_nonnegative
        CHECK (low_stock_threshold >= 0),
    CONSTRAINT products_measurement_unit_id_fkey
        FOREIGN KEY (measurement_unit_id) REFERENCES measurement_units(id),
    CONSTRAINT products_brand_id_fkey
        FOREIGN KEY (brand_id) REFERENCES brands(id),
    CONSTRAINT products_category_id_fkey
        FOREIGN KEY (category_id) REFERENCES categories(id),
    CONSTRAINT products_material_id_fkey
        FOREIGN KEY (material_id) REFERENCES materials(id)
) STRICT;

CREATE UNIQUE INDEX ix_products_sku ON products (sku);
CREATE INDEX ix_products_brand_id ON products (brand_id);
CREATE INDEX ix_products_category_id ON products (category_id);
CREATE INDEX ix_products_material_id ON products (material_id);
CREATE INDEX ix_products_stock_quantity ON products (stock_quantity);

CREATE TABLE price_history (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER,
    old_price  INTEGER NOT NULL,
    new_price  INTEGER NOT NULL,
    changed_at TEXT NOT NULL,
    CONSTRAINT ck_price_history_old_price_range
        CHECK (old_price BETWEEN -999999999999 AND 999999999999),
    CONSTRAINT ck_price_history_new_price_range
        CHECK (new_price BETWEEN -999999999999 AND 999999999999),
    CONSTRAINT ck_price_history_changed_at_format CHECK (
        changed_at GLOB
        '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]Z'
    ),
    CONSTRAINT price_history_product_id_fkey
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
) STRICT;

CREATE INDEX ix_price_history_product_id ON price_history (product_id);

-- +goose Down
DROP INDEX ix_price_history_product_id;
DROP INDEX ix_products_stock_quantity;
DROP INDEX ix_products_material_id;
DROP INDEX ix_products_category_id;
DROP INDEX ix_products_brand_id;
DROP INDEX ix_products_sku;
-- Reverse creation order; price_history references products, and products
-- references the catalog tables.
DROP TABLE price_history;
DROP TABLE products;
DROP TABLE measurement_units;
DROP TABLE brands;
DROP TABLE materials;
DROP INDEX ix_categories_code;
DROP TABLE categories;
