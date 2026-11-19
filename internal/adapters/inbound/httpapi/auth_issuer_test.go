package httpapi_test

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"inventory-desktop/internal/adapters/inbound/httpapi"
	"inventory-desktop/internal/adapters/outbound/persistence/gormstore"
	"inventory-desktop/internal/adapters/outbound/security"
	"inventory-desktop/internal/application"
	"inventory-desktop/internal/db"
	"inventory-desktop/internal/domain"
)

// TestAccessTokensAreBoundToIssuer proves that an access token minted for a
// different issuer is rejected. Both services share one temporary SQLite store;
// only the issuer differs, so a rejection cannot be explained by a missing user
// row.
func TestAccessTokensAreBoundToIssuer(t *testing.T) {
	ctx := context.Background()
	gormDB, conn, err := db.OpenSQLiteGORM(filepath.Join(t.TempDir(), "issuer.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { conn.Close() })
	if err := db.MigrateSQLite(ctx, conn); err != nil {
		t.Fatal(err)
	}

	users := gormstore.NewUserStore(gormDB)
	tokens := gormstore.NewRefreshTokenStore(gormDB)
	password := "password123"
	passwords := security.NewPasswordHasher(4)
	hash, err := passwords.Hash(password)
	if err != nil {
		t.Fatal(err)
	}
	user := &domain.User{FullName: "Issuer User", Email: "issuer@example.com", HashedPassword: hash, IsActive: true}
	if err := users.Create(ctx, user); err != nil {
		t.Fatal(err)
	}

	const secret = "shared-test-secret"
	refreshTokens := security.NewRefreshTokenService()
	sqliteService := application.NewAuthService(
		users, tokens, passwords,
		security.NewAccessTokenIssuer(secret, 30*time.Minute, "inventory-desktop/sqlite"),
		refreshTokens, 24*time.Hour,
	)
	foreignService := application.NewAuthService(
		users, tokens, passwords,
		security.NewAccessTokenIssuer(secret, 30*time.Minute, "inventory-desktop/other"),
		refreshTokens, 24*time.Hour,
	)

	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	userService := application.NewUserService(users, tokens, passwords)
	server := httptest.NewServer(httpapi.NewRouter(httpapi.Deps{Auth: sqliteService, Users: userService, Logger: logger, Backend: "sqlite"}))
	defer server.Close()

	sqliteLogin, err := sqliteService.Login(ctx, user.Email, password)
	if err != nil {
		t.Fatal(err)
	}
	foreignLogin, err := foreignService.Login(ctx, user.Email, password)
	if err != nil {
		t.Fatal(err)
	}

	t.Run("foreign issuer token rejected", func(t *testing.T) {
		assertProtectedStatus(t, server.URL, foreignLogin.AccessToken, http.StatusUnauthorized)
	})
	t.Run("own tokens still authenticate", func(t *testing.T) {
		// The test user is not a superuser, so reaching 403 proves the auth
		// middleware accepted the token instead of rejecting it with 401.
		assertProtectedStatus(t, server.URL, sqliteLogin.AccessToken, http.StatusForbidden)
	})
}

func assertProtectedStatus(t *testing.T, baseURL, token string, want int) {
	t.Helper()
	request, err := http.NewRequest(http.MethodGet, baseURL+"/api/v1/users", nil)
	if err != nil {
		t.Fatal(err)
	}
	request.Header.Set("Authorization", "Bearer "+token)
	response, err := http.DefaultClient.Do(request)
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	if response.StatusCode != want {
		body, _ := io.ReadAll(response.Body)
		t.Fatalf("status = %d body = %s, want %d", response.StatusCode, body, want)
	}
}
