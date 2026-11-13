package db

import "testing"

// The squashed baseline declares clients.debt_amount in its final shape.
func TestSQLiteClientDebtSchema(t *testing.T) {
	conn := openMigratedSQLite(t)

	var columnType string
	if err := conn.QueryRow(
		`SELECT type FROM pragma_table_info('clients') WHERE name = 'debt_amount'`,
	).Scan(&columnType); err != nil {
		t.Fatal(err)
	}
	if columnType != "INTEGER" {
		t.Fatalf("debt_amount type = %q, want INTEGER", columnType)
	}

	result, err := conn.Exec(
		`INSERT INTO clients (created_at, name) VALUES (?, ?)`, schemaTestTimestamp, "Default client",
	)
	if err != nil {
		t.Fatal(err)
	}
	clientID, err := result.LastInsertId()
	if err != nil {
		t.Fatal(err)
	}
	var debt int64
	if err := conn.QueryRow(`SELECT debt_amount FROM clients WHERE id = ?`, clientID).Scan(&debt); err != nil {
		t.Fatal(err)
	}
	if debt != 0 {
		t.Fatalf("new client debt_amount = %d, want default 0", debt)
	}

	if _, err := conn.Exec(`UPDATE clients SET debt_amount = -1 WHERE id = ?`, clientID); err == nil {
		t.Fatal("clients.debt_amount accepted a negative value")
	}
	if _, err := conn.Exec(`UPDATE clients SET debt_amount = 100 WHERE id = ?`, clientID); err != nil {
		t.Fatalf("clients.debt_amount rejected a valid value: %v", err)
	}
}
