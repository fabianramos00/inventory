package gormstore

import (
	"fmt"

	"github.com/shopspring/decimal"
)

func moneyToDB(value decimal.Decimal) any {
	return value.Round(2).Shift(2).IntPart()
}

func moneyFromDB(value any) (decimal.Decimal, error) {
	switch raw := value.(type) {
	case int64:
		return decimal.New(raw, -2), nil
	case string:
		return decimal.NewFromString(raw)
	case []byte:
		return decimal.NewFromString(string(raw))
	default:
		return decimal.Zero, fmt.Errorf("unsupported money value %T", value)
	}
}
