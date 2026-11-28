package inbound

import (
	"context"

	"github.com/shopspring/decimal"

	"inventory-desktop/internal/domain"
)

type CreateClientPaymentInput struct {
	ClientID      int64
	Amount        decimal.Decimal
	PaymentMethod string
	Reference     *string
	Note          *string
	CreatedByID   int64
}

type ClientPaymentAllocation struct {
	SaleID int64
	Amount decimal.Decimal
}

type ClientPaymentResult struct {
	PaymentID     int64
	ClientID      int64
	Amount        decimal.Decimal
	Reference     *string
	Note          *string
	RemainingDebt decimal.Decimal
	Allocations   []ClientPaymentAllocation
}

type ClientPaymentList struct {
	Items   []*domain.ClientPayment
	HasNext bool
	Skip    int
	Limit   int
}

type ClientPaymentDetail struct {
	Payment     *domain.ClientPayment
	Allocations []*domain.SalePayment
}

type ClientPaymentUseCase interface {
	CreateClientPayment(ctx context.Context, input CreateClientPaymentInput) (*ClientPaymentResult, error)
	ListClientPayments(ctx context.Context, clientID int64, skip, limit int) (*ClientPaymentList, error)
	GetClientPayment(ctx context.Context, clientID, paymentID int64) (*ClientPaymentDetail, error)
}
