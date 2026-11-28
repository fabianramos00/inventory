package httpapi

import (
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/shopspring/decimal"

	"inventory-desktop/internal/domain"
	"inventory-desktop/internal/ports/inbound"
)

const maxAmountLiteralLength = 32

var (
	errInvalidClientPaymentAmount = errors.New("invalid client payment amount")
	maxClientPaymentAmount        = decimal.RequireFromString(domain.MaxMoneyAmount)
)

// clientPaymentAmount accepts only a plain JSON number: no strings, exponent,
// NaN/Inf, more than two decimals, non-positive values, or amounts above the
// money ceiling.
type clientPaymentAmount struct {
	decimal.Decimal
}

func (a *clientPaymentAmount) UnmarshalJSON(data []byte) error {
	text := strings.TrimSpace(string(data))
	if len(text) == 0 || len(text) > maxAmountLiteralLength {
		return errInvalidClientPaymentAmount
	}
	for _, r := range text {
		if (r < '0' || r > '9') && r != '-' && r != '.' {
			return errInvalidClientPaymentAmount
		}
	}
	value, err := decimal.NewFromString(text)
	if err != nil {
		return errInvalidClientPaymentAmount
	}
	if value.Exponent() < -2 || !value.IsPositive() || value.GreaterThan(maxClientPaymentAmount) {
		return errInvalidClientPaymentAmount
	}
	a.Decimal = value
	return nil
}

type createClientPaymentRequest struct {
	Amount        clientPaymentAmount `json:"amount"`
	PaymentMethod string              `json:"payment_method"`
	Reference     *string             `json:"reference"`
	Note          *string             `json:"note"`
}

type clientPaymentAllocationResponse struct {
	SaleID int64     `json:"sale_id"`
	Amount moneyJSON `json:"amount"`
}

type clientPaymentResponse struct {
	PaymentID     int64                             `json:"payment_id"`
	ClientID      int64                             `json:"client_id"`
	Amount        moneyJSON                         `json:"amount"`
	Reference     *string                           `json:"reference"`
	Note          *string                           `json:"note"`
	RemainingDebt moneyJSON                         `json:"remaining_debt"`
	Allocations   []clientPaymentAllocationResponse `json:"allocations"`
}

type clientPaymentHistoryItemResponse struct {
	ID              int64         `json:"id"`
	ClientID        int64         `json:"client_id"`
	Amount          moneyJSON     `json:"amount"`
	PaymentMethod   string        `json:"payment_method"`
	PaidAt          string        `json:"paid_at"`
	Reference       *string       `json:"reference"`
	Note            *string       `json:"note"`
	CreatedAt       string        `json:"created_at"`
	CreatedByID     int64         `json:"created_by_id"`
	CreatedBy       *userResponse `json:"created_by"`
	AllocationCount int           `json:"allocation_count"`
}

type clientPaymentDetailResponse struct {
	clientPaymentHistoryItemResponse
	Allocations []salePaymentResponse `json:"allocations"`
}

type ClientPaymentHandler struct {
	service inbound.ClientPaymentUseCase
	logger  *slog.Logger
}

func NewClientPaymentHandler(service inbound.ClientPaymentUseCase, logger *slog.Logger) *ClientPaymentHandler {
	return &ClientPaymentHandler{service: service, logger: logger}
}

func (h *ClientPaymentHandler) Create(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeError(w, http.StatusUnprocessableEntity, "Invalid client id", "VALIDATION_ERROR")
		return
	}
	var body createClientPaymentRequest
	if err := decodeJSON(w, r, &body); err != nil {
		writeRequestError(w, err)
		return
	}
	user := UserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "Not authenticated", "NOT_AUTHENTICATED")
		return
	}
	if h.service == nil {
		h.logger.Error("client payment service is not configured")
		writeError(w, http.StatusInternalServerError, "Internal server error", "INTERNAL_ERROR")
		return
	}
	result, err := h.service.CreateClientPayment(r.Context(), inbound.CreateClientPaymentInput{
		ClientID:      id,
		Amount:        body.Amount.Decimal,
		PaymentMethod: body.PaymentMethod,
		Reference:     body.Reference,
		Note:          body.Note,
		CreatedByID:   user.ID,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	allocations := make([]clientPaymentAllocationResponse, len(result.Allocations))
	for i, allocation := range result.Allocations {
		allocations[i] = clientPaymentAllocationResponse{
			SaleID: allocation.SaleID,
			Amount: moneyJSON(allocation.Amount),
		}
	}
	writeJSON(w, http.StatusOK, clientPaymentResponse{
		PaymentID:     result.PaymentID,
		ClientID:      result.ClientID,
		Amount:        moneyJSON(result.Amount),
		Reference:     result.Reference,
		Note:          result.Note,
		RemainingDebt: moneyJSON(result.RemainingDebt),
		Allocations:   allocations,
	})
}

func (h *ClientPaymentHandler) List(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeError(w, http.StatusUnprocessableEntity, "Invalid client id", "VALIDATION_ERROR")
		return
	}
	skip, limit, _, err := parseListQuery(r)
	if err != nil {
		writeError(w, http.StatusUnprocessableEntity, "Invalid query parameters", "VALIDATION_ERROR")
		return
	}
	if h.service == nil {
		h.logger.Error("client payment service is not configured")
		writeError(w, http.StatusInternalServerError, "Internal server error", "INTERNAL_ERROR")
		return
	}
	result, err := h.service.ListClientPayments(r.Context(), id, skip, limit)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	items := make([]clientPaymentHistoryItemResponse, len(result.Items))
	for i, payment := range result.Items {
		items[i] = newClientPaymentHistoryItemResponse(payment)
	}
	writePage(w, items, result.HasNext, result.Skip, result.Limit)
}

func (h *ClientPaymentHandler) Get(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeError(w, http.StatusUnprocessableEntity, "Invalid client id", "VALIDATION_ERROR")
		return
	}
	paymentID, ok := pathValueID(r, "payment_id")
	if !ok {
		writeError(w, http.StatusUnprocessableEntity, "Invalid payment id", "VALIDATION_ERROR")
		return
	}
	if h.service == nil {
		h.logger.Error("client payment service is not configured")
		writeError(w, http.StatusInternalServerError, "Internal server error", "INTERNAL_ERROR")
		return
	}
	detail, err := h.service.GetClientPayment(r.Context(), id, paymentID)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	response := clientPaymentDetailResponse{
		clientPaymentHistoryItemResponse: newClientPaymentHistoryItemResponse(detail.Payment),
		Allocations:                      make([]salePaymentResponse, len(detail.Allocations)),
	}
	for i, allocation := range detail.Allocations {
		response.Allocations[i] = newSalePaymentResponse(allocation)
	}
	writeJSON(w, http.StatusOK, response)
}

func newClientPaymentHistoryItemResponse(payment *domain.ClientPayment) clientPaymentHistoryItemResponse {
	response := clientPaymentHistoryItemResponse{
		ID:              payment.ID,
		ClientID:        payment.ClientID,
		Amount:          moneyJSON(payment.Amount),
		PaymentMethod:   payment.PaymentMethod,
		PaidAt:          payment.PaidAt.UTC().Format(time.RFC3339),
		Reference:       payment.Reference,
		Note:            payment.Note,
		CreatedAt:       payment.CreatedAt.UTC().Format(time.RFC3339),
		CreatedByID:     payment.CreatedByID,
		AllocationCount: payment.AllocationCount,
	}
	if payment.CreatedBy != nil {
		response.CreatedBy = newUserResponse(payment.CreatedBy)
	}
	return response
}

func (h *ClientPaymentHandler) writeError(w http.ResponseWriter, r *http.Request, err error) {
	var notFound *domain.NotFoundError
	switch {
	case errors.As(err, &notFound):
		writeError(w, http.StatusNotFound, notFound.Error(), "")
	case errors.Is(err, domain.ErrNotFound):
		writeError(w, http.StatusNotFound, "Client not found", "")
	case errors.Is(err, domain.ErrValidation):
		detail := strings.TrimPrefix(err.Error(), domain.ErrValidation.Error()+": ")
		writeError(w, http.StatusUnprocessableEntity, detail, "VALIDATION_ERROR")
	default:
		h.logger.Error("client payment request failed", "request_id", requestIDFrom(r.Context()), "error", err)
		writeError(w, http.StatusInternalServerError, "Internal server error", "INTERNAL_ERROR")
	}
}
