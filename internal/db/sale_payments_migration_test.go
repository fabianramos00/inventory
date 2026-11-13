package db

import (
	"database/sql"
	"strings"
	"testing"
)

// The squashed baseline creates the payment ledger in its final shape, so the
// only thing left to guard is that shape: no sales.payment_method, the ledger
// constraints, and the cascade from sales.
func TestSQLiteSalePaymentsSchema(t *testing.T) {
	conn := openMigratedSQLite(t)

	var paymentMethodColumn int
	if err := conn.QueryRow(
		`SELECT count(*) FROM pragma_table_info('sales') WHERE name = 'payment_method'`,
	).Scan(&paymentMethodColumn); err != nil {
		t.Fatal(err)
	}
	if paymentMethodColumn != 0 {
		t.Fatal("sales.payment_method exists, want the final ledger shape")
	}

	assertSalesIndexes(t, conn)
	assertSalesConstraints(t, conn)

	var indexCount int
	if err := conn.QueryRow(
		`SELECT count(*) FROM sqlite_master WHERE type = 'index' AND name = 'ix_sale_payments_sale_id_created_at_id'`,
	).Scan(&indexCount); err != nil {
		t.Fatal(err)
	}
	if indexCount != 1 {
		t.Fatalf("sale_payments index rows = %d, want 1", indexCount)
	}

	res, err := conn.Exec(
		`INSERT INTO users (full_name, email, hashed_password) VALUES (?, ?, ?)`,
		"Ledger User", "ledger@example.test", "hash",
	)
	if err != nil {
		t.Fatal(err)
	}
	userID, err := res.LastInsertId()
	if err != nil {
		t.Fatal(err)
	}
	res, err = conn.Exec(
		`INSERT INTO sales (created_at, total_amount, amount_paid, created_by_id) VALUES (?, ?, ?, ?)`,
		schemaTestTimestamp, 500, 500, userID,
	)
	if err != nil {
		t.Fatal(err)
	}
	saleID, err := res.LastInsertId()
	if err != nil {
		t.Fatal(err)
	}

	for _, amount := range []int64{0, -1} {
		if _, err := conn.Exec(
			`INSERT INTO sale_payments (sale_id, amount, payment_method, created_at) VALUES (?, ?, 'CASH', ?)`,
			saleID, amount, schemaTestTimestamp,
		); err == nil {
			t.Fatalf("sale_payments accepted amount %d", amount)
		}
	}
	if _, err := conn.Exec(
		`INSERT INTO sale_payments (sale_id, amount, payment_method, created_at) VALUES (?, 1, 'BITCOIN', ?)`,
		saleID, schemaTestTimestamp,
	); err == nil {
		t.Fatal("sale_payments accepted an invalid method")
	}
	if _, err := conn.Exec(
		`INSERT INTO sales (created_at, total_amount, amount_paid, payment_status) VALUES (?, 1, 0, 'BOGUS')`,
		schemaTestTimestamp,
	); err == nil {
		t.Fatal("sales accepted an invalid payment_status")
	}

	if _, err := conn.Exec(
		`INSERT INTO sale_payments (sale_id, amount, payment_method, created_at, created_by_id)
		 VALUES (?, 500, 'CASH', ?, ?)`,
		saleID, schemaTestTimestamp, userID,
	); err != nil {
		t.Fatal(err)
	}

	if _, err := conn.Exec(`DELETE FROM sales WHERE id = ?`, saleID); err != nil {
		t.Fatal(err)
	}
	if got := countRows(t, conn, `SELECT count(*) FROM sale_payments WHERE sale_id = ?`, saleID); got != 0 {
		t.Fatalf("sale_payments rows after sale delete = %d, want 0", got)
	}

	assertForeignKey(t, conn, "sale_payments", "sales", "sale_id", "CASCADE")
	assertForeignKey(t, conn, "sale_payments", "users", "created_by_id", "NO ACTION")
	assertForeignKey(t, conn, "sale_items", "sales", "sale_id", "NO ACTION")
}

func assertSalesIndexes(t *testing.T, conn *sql.DB) {
	t.Helper()
	want := map[string]bool{
		"ix_sales_created_at":      true,
		"ix_sales_payment_status":  true,
		"ix_sales_delivery_status": true,
		"ix_sales_client_id":       true,
		"ix_sales_created_by_id":   true,
	}
	rows, err := conn.Query(
		`SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'sales' AND name NOT LIKE 'sqlite_autoindex%'`,
	)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	got := map[string]bool{}
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			t.Fatal(err)
		}
		got[name] = true
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	for name := range want {
		if !got[name] {
			t.Fatalf("sales is missing index %s", name)
		}
	}
	if got["ix_sales_payment_method"] {
		t.Fatal("sales still has ix_sales_payment_method")
	}
}

func assertSalesConstraints(t *testing.T, conn *sql.DB) {
	t.Helper()
	var ddl string
	if err := conn.QueryRow(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'sales'`).Scan(&ddl); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{
		"ck_sales_created_at_format",
		"ck_sales_updated_at_format",
		"ck_sales_total_amount_nonnegative",
		"ck_sales_total_amount_range",
		"ck_sales_amount_paid_range",
		"ck_sales_payment_status",
		"ck_sales_delivery_status",
		"fk_sales_client_id",
		"sales_created_by_id_fkey",
	} {
		if !strings.Contains(ddl, name) {
			t.Fatalf("sales is missing constraint %s", name)
		}
	}
	if strings.Contains(ddl, "payment_method") {
		t.Fatal("sales DDL still mentions payment_method")
	}
	if !strings.Contains(strings.ToUpper(ddl), "STRICT") {
		t.Fatal("sales is not STRICT")
	}
}

func assertForeignKey(t *testing.T, conn *sql.DB, table, refTable, from, onDelete string) {
	t.Helper()
	rows, err := conn.Query(`PRAGMA foreign_key_list('` + table + `')`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var (
			id, seq                       int
			ref, fromCol, toCol, onUpdate string
			onDeleteValue, match          string
		)
		if err := rows.Scan(&id, &seq, &ref, &fromCol, &toCol, &onUpdate, &onDeleteValue, &match); err != nil {
			t.Fatal(err)
		}
		if ref == refTable && fromCol == from {
			if onDeleteValue != onDelete {
				t.Fatalf("%s.%s ON DELETE = %s, want %s", table, from, onDeleteValue, onDelete)
			}
			return
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	t.Fatalf("%s has no foreign key %s -> %s", table, from, refTable)
}
