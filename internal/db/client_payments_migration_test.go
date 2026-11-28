package db

import (
	"context"
	"path/filepath"
	"testing"

	"github.com/pressly/goose/v3"

	sqlitemigrations "inventory-desktop/migrations/sqlite"
)

// 00005 is additive on the way up and a sale_payments table rebuild on the
// way down. Every cent must survive both directions.
func TestSQLiteClientPaymentsMigrationRoundTrip(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "client-payments.sqlite")
	_, conn, err := OpenSQLiteGORM(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { conn.Close() })
	if err := MigrateSQLite(ctx, conn); err != nil {
		t.Fatal(err)
	}

	if got := countRows(t, conn, `SELECT MAX(version_id) FROM goose_db_version WHERE is_applied = 1`); got != 5 {
		t.Fatalf("goose version = %d, want 5", got)
	}
	for _, index := range []string{
		"ix_client_payments_client_id_created_at_id",
		"ix_sale_payments_client_payment_id",
	} {
		if got := countRows(t, conn, `SELECT count(*) FROM sqlite_master WHERE type = 'index' AND name = ?`, index); got != 1 {
			t.Fatalf("index %s exists = %d, want 1", index, got)
		}
	}
	for _, trigger := range []string{
		"trg_sale_payments_allocation_insert",
		"trg_sale_payments_allocation_update",
		"trg_client_payments_no_update",
		"trg_client_payments_no_delete",
		"trg_sale_payments_no_update_linked",
		"trg_sale_payments_no_delete_linked",
	} {
		if got := countRows(t, conn, `SELECT count(*) FROM sqlite_master WHERE type = 'trigger' AND name = ?`, trigger); got != 1 {
			t.Fatalf("trigger %s exists = %d, want 1", trigger, got)
		}
	}
	if got := countRows(t, conn, `SELECT count(*) FROM pragma_foreign_key_check`); got != 0 {
		t.Fatalf("foreign key violations after up = %d, want 0", got)
	}

	insert := func(query string, args ...any) int64 {
		t.Helper()
		res, err := conn.Exec(query, args...)
		if err != nil {
			t.Fatalf("seed %q: %v", query, err)
		}
		id, err := res.LastInsertId()
		if err != nil {
			t.Fatal(err)
		}
		return id
	}

	userID := insert(
		`INSERT INTO users (full_name, email, hashed_password) VALUES (?, ?, ?)`,
		"Migration User", "migration@example.test", "hash",
	)
	clientID := insert(
		`INSERT INTO clients (created_at, name) VALUES (?, ?)`,
		schemaTestTimestamp, "Migration Client",
	)
	saleID := insert(
		`INSERT INTO sales (created_at, total_amount, amount_paid, client_id, created_by_id) VALUES (?, ?, ?, ?, ?)`,
		schemaTestTimestamp, 10000, 10000, clientID, userID,
	)
	unlinkedID := insert(
		`INSERT INTO sale_payments (sale_id, amount, payment_method, created_at, created_by_id) VALUES (?, ?, 'CASH', ?, ?)`,
		saleID, 4000, schemaTestTimestamp, userID,
	)
	parentID := insert(
		`INSERT INTO client_payments (client_id, amount, payment_method, paid_at, created_at, created_by_id) VALUES (?, ?, 'CASH', ?, ?, ?)`,
		clientID, 6000, schemaTestTimestamp, schemaTestTimestamp, userID,
	)
	linkedID := insert(
		`INSERT INTO sale_payments (sale_id, amount, payment_method, created_at, created_by_id, client_payment_id) VALUES (?, ?, 'CASH', ?, ?, ?)`,
		saleID, 6000, schemaTestTimestamp, userID, parentID,
	)

	provider, err := goose.NewProvider(goose.DialectSQLite3, conn, sqlitemigrations.FS)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := provider.DownTo(ctx, 4); err != nil {
		t.Fatalf("migrate down to 4: %v", err)
	}

	if got := countRows(t, conn, `SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name = 'client_payments'`); got != 0 {
		t.Fatalf("client_payments table after down = %d, want 0", got)
	}
	if got := countRows(t, conn, `SELECT count(*) FROM pragma_table_info('sale_payments') WHERE name = 'client_payment_id'`); got != 0 {
		t.Fatalf("sale_payments.client_payment_id after down = %d, want 0", got)
	}
	if got := countRows(t, conn, `SELECT count(*) FROM sale_payments`); got != 2 {
		t.Fatalf("sale_payments rows after down = %d, want 2", got)
	}
	for _, row := range []struct {
		id     int64
		amount int64
	}{{unlinkedID, 4000}, {linkedID, 6000}} {
		var amount int64
		if err := conn.QueryRow(`SELECT amount FROM sale_payments WHERE id = ?`, row.id).Scan(&amount); err != nil {
			t.Fatal(err)
		}
		if amount != row.amount {
			t.Fatalf("sale_payments %d amount after down = %d, want %d", row.id, amount, row.amount)
		}
	}

	if _, err := provider.Up(ctx); err != nil {
		t.Fatalf("migrate up again: %v", err)
	}
	if got := countRows(t, conn, `SELECT count(*) FROM client_payments`); got != 0 {
		t.Fatalf("client_payments rows after re-up = %d, want 0 (no backfill)", got)
	}
	if got := countRows(t, conn, `SELECT count(*) FROM sale_payments WHERE client_payment_id IS NOT NULL`); got != 0 {
		t.Fatalf("linked sale_payments after re-up = %d, want 0", got)
	}
	if got := countRows(t, conn, `SELECT count(*) FROM sale_payments`); got != 2 {
		t.Fatalf("sale_payments rows after re-up = %d, want 2", got)
	}
	if violations := foreignKeyViolations(t, sqliteConn(t, conn)); len(violations) != 0 {
		t.Fatalf("foreign key violations after down/up: %v", violations)
	}
}

func TestSQLiteClientPaymentsTriggers(t *testing.T) {
	conn := openMigratedSQLite(t)

	insert := func(query string, args ...any) int64 {
		t.Helper()
		res, err := conn.Exec(query, args...)
		if err != nil {
			t.Fatalf("seed %q: %v", query, err)
		}
		id, err := res.LastInsertId()
		if err != nil {
			t.Fatal(err)
		}
		return id
	}

	userID := insert(
		`INSERT INTO users (full_name, email, hashed_password) VALUES (?, ?, ?)`,
		"Trigger User", "trigger@example.test", "hash",
	)
	clientA := insert(`INSERT INTO clients (created_at, name) VALUES (?, ?)`, schemaTestTimestamp, "Client A")
	clientB := insert(`INSERT INTO clients (created_at, name) VALUES (?, ?)`, schemaTestTimestamp, "Client B")
	saleA := insert(
		`INSERT INTO sales (created_at, total_amount, amount_paid, client_id) VALUES (?, ?, 0, ?)`,
		schemaTestTimestamp, 10000, clientA,
	)
	saleB := insert(
		`INSERT INTO sales (created_at, total_amount, amount_paid, client_id) VALUES (?, ?, 0, ?)`,
		schemaTestTimestamp, 10000, clientB,
	)
	parent := insert(
		`INSERT INTO client_payments (client_id, amount, payment_method, paid_at, created_at, created_by_id) VALUES (?, 10000, 'CASH', ?, ?, ?)`,
		clientA, schemaTestTimestamp, schemaTestTimestamp, userID,
	)
	linked := insert(
		`INSERT INTO sale_payments (sale_id, amount, payment_method, created_at, created_by_id, client_payment_id) VALUES (?, 10000, 'CASH', ?, ?, ?)`,
		saleA, schemaTestTimestamp, userID, parent,
	)
	crossParent := insert(
		`INSERT INTO client_payments (client_id, amount, payment_method, paid_at, created_at, created_by_id) VALUES (?, 5000, 'CASH', ?, ?, ?)`,
		clientA, schemaTestTimestamp, schemaTestTimestamp, userID,
	)

	if _, err := conn.Exec(`UPDATE client_payments SET amount = amount WHERE id = ?`, parent); err == nil {
		t.Fatal("client_payments update succeeded, want abort")
	}
	if _, err := conn.Exec(`DELETE FROM client_payments WHERE id = ?`, parent); err == nil {
		t.Fatal("client_payments delete succeeded, want abort")
	}
	if _, err := conn.Exec(`UPDATE sale_payments SET amount = amount WHERE id = ?`, linked); err == nil {
		t.Fatal("linked sale_payments update succeeded, want abort")
	}
	if _, err := conn.Exec(`DELETE FROM sale_payments WHERE id = ?`, linked); err == nil {
		t.Fatal("linked sale_payments delete succeeded, want abort")
	}
	if _, err := conn.Exec(
		`INSERT INTO sale_payments (sale_id, amount, payment_method, created_at, client_payment_id) VALUES (?, 1, 'CASH', ?, ?)`,
		saleB, schemaTestTimestamp, crossParent,
	); err == nil {
		t.Fatal("cross-client allocation succeeded, want abort")
	}
	if _, err := conn.Exec(
		`INSERT INTO sale_payments (sale_id, amount, payment_method, created_at, client_payment_id) VALUES (?, 1, 'CASH', ?, ?)`,
		saleA, schemaTestTimestamp, parent,
	); err == nil {
		t.Fatal("over-allocation succeeded, want abort")
	}

	unlinked, err := conn.Exec(
		`INSERT INTO sale_payments (sale_id, amount, payment_method, created_at) VALUES (?, 1, 'CASH', ?)`,
		saleA, schemaTestTimestamp,
	)
	if err != nil {
		t.Fatalf("unlinked sale_payment rejected: %v", err)
	}
	unlinkedID, err := unlinked.LastInsertId()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(
		`UPDATE sale_payments SET client_payment_id = ? WHERE id = ?`, crossParent, unlinkedID,
	); err == nil {
		t.Fatal("attaching an unlinked sale_payment to a client payment succeeded, want abort")
	}
	var attached any
	if err := conn.QueryRow(`SELECT client_payment_id FROM sale_payments WHERE id = ?`, unlinkedID).Scan(&attached); err != nil {
		t.Fatal(err)
	}
	if attached != nil {
		t.Fatalf("unlinked sale_payment client_payment_id = %v after rejected attach, want NULL", attached)
	}
	if _, err := conn.Exec(`DELETE FROM sale_payments WHERE id = ?`, unlinkedID); err != nil {
		t.Fatalf("unlinked sale_payment delete rejected: %v", err)
	}
}
