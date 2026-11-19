package persistence_test

import (
	"context"
	"sync"
	"testing"

	"github.com/shopspring/decimal"

	"inventory-desktop/internal/adapters/outbound/persistence/gormstore"
	"inventory-desktop/internal/application"
	"inventory-desktop/internal/domain"
	"inventory-desktop/internal/ports/inbound"
)

// Two independent service instances model two HTTP requests racing on the same
// order. Repeating the race makes an unlocked read-modify-write likely to show
// up instead of relying on a single lucky interleaving.
func TestConcurrentReceiveTwoServices(t *testing.T) {
	repos := openSQLiteRepositories(t)
	ctx := context.Background()
	product, _, provider, user := seedPurchaseOrderForConcurrency(t, repos, "race", 5)

	setup := func() *application.PurchaseOrderService {
		return application.NewPurchaseOrderService(
			gormstore.NewPurchaseOrderStore(repos.gorm),
			gormstore.NewUnitOfWork(repos.gorm),
		)
	}
	services := [2]*application.PurchaseOrderService{setup(), setup()}
	received := domain.OrderStatusReceived
	for iteration := 1; iteration <= 3; iteration++ {
		order, err := services[0].Create(ctx, inbound.CreatePurchaseOrderInput{
			ProviderID:  provider.ID,
			CreatedByID: user.ID,
			Items:       []inbound.CreateOrderItemInput{{ProductID: product.ID, Quantity: 5, UnitCost: decimal.RequireFromString("2.50")}},
		})
		if err != nil {
			t.Fatal(err)
		}

		start := make(chan struct{})
		results := make(chan error, 2)
		var wg sync.WaitGroup
		for _, service := range services {
			wg.Add(1)
			go func(service *application.PurchaseOrderService) {
				defer wg.Done()
				<-start
				_, err := service.Update(ctx, order.ID, inbound.UpdatePurchaseOrderInput{
					Status: inbound.Optional[string]{Set: true, Value: &received},
				})
				results <- err
			}(service)
		}
		close(start)
		wg.Wait()
		close(results)

		for err := range results {
			if err != nil {
				t.Fatalf("iteration %d: concurrent receive error: %v", iteration, err)
			}
		}
		if stock := qaStock(t, repos, product.ID); stock != iteration*5 {
			t.Fatalf("iteration %d: stock = %d, want %d", iteration, stock, iteration*5)
		}
	}

	var catalogs int
	if err := repos.gorm.Raw(
		"SELECT COUNT(*) FROM supplier_catalogs WHERE product_id = ?", product.ID,
	).Row().Scan(&catalogs); err != nil {
		t.Fatal(err)
	}
	if catalogs != 1 {
		t.Fatalf("catalog rows = %d, want 1", catalogs)
	}
}

func seedPurchaseOrderForConcurrency(t *testing.T, repos *repositories, suffix string, quantity int) (*domain.Product, *domain.PurchaseOrder, *domain.Provider, *domain.User) {
	t.Helper()
	ctx := context.Background()
	category, err := repos.categories.Create(ctx, &domain.Category{Name: "concurrency " + suffix + " category"})
	if err != nil {
		t.Fatal(err)
	}
	brand, err := repos.brands.Create(ctx, &domain.Brand{Name: "concurrency " + suffix + " brand"})
	if err != nil {
		t.Fatal(err)
	}
	material, err := repos.materials.Create(ctx, &domain.Material{Name: "concurrency " + suffix + " material"})
	if err != nil {
		t.Fatal(err)
	}
	product, err := repos.products.Create(ctx, &domain.Product{
		SKU:               "QA-CONCURRENCY-" + suffix,
		Name:              "QA concurrency " + suffix + " product",
		Price:             decimal.RequireFromString("10.00"),
		Cost:              decimal.RequireFromString("1.00"),
		StockQuantity:     0,
		LowStockThreshold: 0,
		BrandID:           brand.ID,
		CategoryID:        category.ID,
		MaterialID:        material.ID,
	})
	if err != nil {
		t.Fatal(err)
	}
	provider, err := repos.providers.Create(ctx, &domain.Provider{Name: "concurrency " + suffix + " provider"})
	if err != nil {
		t.Fatal(err)
	}
	user := createUser(t, repos, "concurrency-"+suffix+"@qa.test")

	order, err := application.NewPurchaseOrderService(repos.purchaseOrders, repos.uow).Create(ctx, inbound.CreatePurchaseOrderInput{
		ProviderID:  provider.ID,
		CreatedByID: user.ID,
		Items:       []inbound.CreateOrderItemInput{{ProductID: product.ID, Quantity: quantity, UnitCost: decimal.RequireFromString("2.50")}},
	})
	if err != nil {
		t.Fatal(err)
	}
	return product, order, provider, user
}

func qaStock(t *testing.T, repos *repositories, productID int64) int {
	t.Helper()
	var stock int
	if err := repos.gorm.Raw("SELECT stock_quantity FROM products WHERE id = ?", productID).Row().Scan(&stock); err != nil {
		t.Fatal(err)
	}
	return stock
}
