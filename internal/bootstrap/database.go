package bootstrap

import (
	"context"
	"database/sql"
	"fmt"
	"io"
	"log/slog"

	"gorm.io/gorm"

	"inventory-desktop/internal/adapters/outbound/persistence/gormstore"
	"inventory-desktop/internal/config"
	"inventory-desktop/internal/db"
	"inventory-desktop/internal/domain"
	"inventory-desktop/internal/ports/outbound"
)

type Stores struct {
	Users            outbound.UserRepository
	RefreshTokens    outbound.RefreshTokenRepository
	Categories       outbound.CatalogRepository[domain.Category]
	Brands           outbound.CatalogRepository[domain.Brand]
	Materials        outbound.CatalogRepository[domain.Material]
	MeasurementUnits outbound.CatalogRepository[domain.MeasurementUnit]
	Products         outbound.ProductRepository
	Clients          outbound.ClientRepository
	Sales            outbound.SaleRepository
	Providers        outbound.ProviderRepository
	SupplierCatalogs outbound.SupplierCatalogRepository
	PurchaseOrders   outbound.PurchaseOrderRepository
	Dashboard        outbound.DashboardRepository
	UnitOfWork       outbound.UnitOfWork
	Closer           func() error
	Backend          string
}

func Open(ctx context.Context, cfg *config.Config, logger *slog.Logger) (*Stores, error) {
	gormDB, conn, err := db.OpenSQLiteGORM(cfg.SQLitePath)
	if err != nil {
		return nil, err
	}
	if cfg.AutoMigrate {
		if err := db.MigrateSQLite(ctx, conn); err != nil {
			conn.Close()
			return nil, err
		}
	} else if err := db.CheckSchemaVersion(ctx, conn); err != nil {
		conn.Close()
		return nil, err
	}
	logger.Info("database ready", "backend", "sqlite", "path", cfg.SQLitePath)
	return newStores(gormDB, conn, "sqlite"), nil
}

// DescribeTarget renders the resolved database target for CLI output.
func DescribeTarget(cfg *config.Config) string {
	return "path=" + cfg.SQLitePath
}

// AnnounceSeedTarget prints the resolved database target before a seed run so
// writing the wrong database is self-evident.
func AnnounceSeedTarget(w io.Writer, cfg *config.Config) {
	fmt.Fprintf(w, "seeding backend=sqlite %s\n", DescribeTarget(cfg))
}

func newStores(gormDB *gorm.DB, conn *sql.DB, backend string) *Stores {
	return &Stores{
		Users:            gormstore.NewUserStore(gormDB),
		RefreshTokens:    gormstore.NewRefreshTokenStore(gormDB),
		Categories:       gormstore.NewCategoryStore(gormDB),
		Brands:           gormstore.NewBrandStore(gormDB),
		Materials:        gormstore.NewMaterialStore(gormDB),
		MeasurementUnits: gormstore.NewMeasurementUnitStore(gormDB),
		Products:         gormstore.NewProductStore(gormDB),
		Clients:          gormstore.NewClientStore(gormDB),
		Sales:            gormstore.NewSaleStore(gormDB),
		Providers:        gormstore.NewProviderStore(gormDB),
		SupplierCatalogs: gormstore.NewSupplierCatalogStore(gormDB),
		PurchaseOrders:   gormstore.NewPurchaseOrderStore(gormDB),
		Dashboard:        gormstore.NewDashboardStore(gormDB),
		UnitOfWork:       gormstore.NewUnitOfWork(gormDB),
		Closer:           conn.Close,
		Backend:          backend,
	}
}
