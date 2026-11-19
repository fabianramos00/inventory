package bootstrap

import (
	"bytes"
	"context"
	"errors"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"inventory-desktop/internal/config"
	"inventory-desktop/internal/db"
	"inventory-desktop/internal/domain"
)

func discardLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

func TestOpenSQLite(t *testing.T) {
	ctx := context.Background()
	cfg := &config.Config{
		SQLitePath:  filepath.Join(t.TempDir(), "data", "inventory.sqlite"),
		AutoMigrate: true,
	}

	stores, err := Open(ctx, cfg, discardLogger())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { stores.Closer() })

	if stores.Backend != "sqlite" {
		t.Fatalf("backend = %q, want sqlite", stores.Backend)
	}
	if stores.Users == nil || stores.RefreshTokens == nil {
		t.Fatal("sqlite stores are not wired")
	}

	user := &domain.User{FullName: "Offline User", Email: "offline@example.com", HashedPassword: "hash", IsActive: true}
	if err := stores.Users.Create(ctx, user); err != nil {
		t.Fatalf("create user on migrated sqlite store: %v", err)
	}
	if _, err := stores.Users.GetByEmail(ctx, user.Email); err != nil {
		t.Fatalf("read user from migrated sqlite store: %v", err)
	}
}

func TestSQLitePermissions(t *testing.T) {
	ctx := context.Background()
	cfg := &config.Config{
		SQLitePath:  filepath.Join(t.TempDir(), "nested", "inventory.sqlite"),
		AutoMigrate: true,
	}

	stores, err := Open(ctx, cfg, discardLogger())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { stores.Closer() })

	dirInfo, err := os.Stat(filepath.Dir(cfg.SQLitePath))
	if err != nil {
		t.Fatal(err)
	}
	if got := dirInfo.Mode().Perm(); got != 0o700 {
		t.Fatalf("sqlite directory mode = %04o, want 0700", got)
	}

	fileInfo, err := os.Stat(cfg.SQLitePath)
	if err != nil {
		t.Fatal(err)
	}
	if got := fileInfo.Mode().Perm(); got != 0o600 {
		t.Fatalf("sqlite file mode = %04o, want 0600", got)
	}
}

func TestOpenRejectsNewerSchema(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "data", "inventory.sqlite")

	_, conn, err := db.OpenSQLiteGORM(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := db.MigrateSQLite(ctx, conn); err != nil {
		t.Fatal(err)
	}
	for version := int64(5); version <= 8; version++ {
		if _, err := conn.Exec("INSERT INTO goose_db_version (version_id, is_applied) VALUES (?, 1)", version); err != nil {
			t.Fatal(err)
		}
	}
	conn.Close()

	cfg := &config.Config{SQLitePath: path, AutoMigrate: true}
	if _, err := Open(ctx, cfg, discardLogger()); !errors.Is(err, db.ErrIncompatibleSchema) {
		t.Fatalf("Open error = %v, want db.ErrIncompatibleSchema", err)
	}
	if _, err := os.Stat(path); err != nil {
		t.Fatalf("database file was removed: %v", err)
	}
}

func TestOpenAcceptsCurrentSchema(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "data", "inventory.sqlite")

	cfg := &config.Config{SQLitePath: path, AutoMigrate: true}
	first, err := Open(ctx, cfg, discardLogger())
	if err != nil {
		t.Fatal(err)
	}
	first.Closer()

	second, err := Open(ctx, cfg, discardLogger())
	if err != nil {
		t.Fatalf("reopening a current database failed: %v", err)
	}
	second.Closer()
}

func TestDescribeTarget(t *testing.T) {
	cfg := &config.Config{SQLitePath: "/tmp/inventory.sqlite"}

	if got := DescribeTarget(cfg); got != "path=/tmp/inventory.sqlite" {
		t.Fatalf("DescribeTarget = %q", got)
	}
}

func TestAnnounceSeedTarget(t *testing.T) {
	cfg := &config.Config{SQLitePath: "/tmp/inventory.sqlite"}

	var out bytes.Buffer
	AnnounceSeedTarget(&out, cfg)
	rendered := out.String()
	if !strings.Contains(rendered, "backend=sqlite") {
		t.Fatalf("output = %q, want the resolved backend", rendered)
	}
	if !strings.Contains(rendered, "path=/tmp/inventory.sqlite") {
		t.Fatalf("output = %q, want the sqlite path", rendered)
	}
}
