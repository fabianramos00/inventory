package application

import "time"

// Timestamps are kept at microsecond precision, matching the legacy API, so a
// write response and a later read are identical.
func nowUTC() time.Time {
	return time.Now().UTC().Truncate(time.Microsecond)
}

func sameText(a, b *string) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return *a == *b
}

func clonePtr[T any](value *T) *T {
	if value == nil {
		return nil
	}
	cloned := *value
	return &cloned
}
