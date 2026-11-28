package db

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"testing"
)

func TestCheckSchemaVersionAcceptsFreshDatabase(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "inventory.sqlite")
	_, conn, err := OpenSQLiteGORM(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { conn.Close() })

	if err := CheckSchemaVersion(ctx, conn); err != nil {
		t.Fatalf("fresh database rejected: %v", err)
	}
	if err := MigrateSQLite(ctx, conn); err != nil {
		t.Fatalf("fresh database migration failed: %v", err)
	}
	var version int64
	if err := conn.QueryRow("SELECT max(version_id) FROM goose_db_version").Scan(&version); err != nil {
		t.Fatal(err)
	}
	if version != 5 {
		t.Fatalf("migrated version = %d, want 5", version)
	}
}

func TestCheckSchemaVersionAcceptsCurrentDatabase(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "inventory.sqlite")
	_, conn, err := OpenSQLiteGORM(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { conn.Close() })

	if err := MigrateSQLite(ctx, conn); err != nil {
		t.Fatal(err)
	}
	if err := CheckSchemaVersion(ctx, conn); err != nil {
		t.Fatalf("current database rejected: %v", err)
	}
	if err := MigrateSQLite(ctx, conn); err != nil {
		t.Fatalf("re-running migrations on a current database failed: %v", err)
	}
}

func TestCheckSchemaVersionRejectsNewerDatabase(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "inventory.sqlite")
	_, conn, err := OpenSQLiteGORM(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { conn.Close() })

	if err := MigrateSQLite(ctx, conn); err != nil {
		t.Fatal(err)
	}
	for version := int64(6); version <= 8; version++ {
		if _, err := conn.Exec("INSERT INTO goose_db_version (version_id, is_applied) VALUES (?, 1)", version); err != nil {
			t.Fatal(err)
		}
	}

	err = CheckSchemaVersion(ctx, conn)
	if !errors.Is(err, ErrIncompatibleSchema) {
		t.Fatalf("CheckSchemaVersion error = %v, want ErrIncompatibleSchema", err)
	}
	for _, want := range []string{"version 6", "newer or different build", "Restore a backup or recreate"} {
		if !strings.Contains(err.Error(), want) {
			t.Fatalf("error %q does not mention %q", err, want)
		}
	}
	if err := MigrateSQLite(ctx, conn); !errors.Is(err, ErrIncompatibleSchema) {
		t.Fatalf("MigrateSQLite error = %v, want ErrIncompatibleSchema", err)
	}
}
