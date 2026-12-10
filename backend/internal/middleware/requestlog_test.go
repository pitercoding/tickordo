package middleware

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/pitercoding/tickordo/internal/logging"
)

// captureLogs makes the default logger write to a buffer until the test ends.
// Tests that use it must not call t.Parallel.
func captureLogs(t *testing.T) *bytes.Buffer {
	t.Helper()

	var buf bytes.Buffer

	previous := slog.Default()
	slog.SetDefault(logging.New(&buf))
	t.Cleanup(func() { slog.SetDefault(previous) })

	return &buf
}

func logRecords(t *testing.T, logs *bytes.Buffer) []map[string]any {
	t.Helper()

	var records []map[string]any

	for _, line := range strings.Split(strings.TrimSpace(logs.String()), "\n") {
		if line == "" {
			continue
		}

		var record map[string]any
		if err := json.Unmarshal([]byte(line), &record); err != nil {
			t.Fatalf("log line is not JSON: %v; line = %q", err, line)
		}

		records = append(records, record)
	}

	return records
}

func TestRequestLog_LogsOutcomeWithTheResponseID(t *testing.T) {
	logs := captureLogs(t)
	handler := RequestLog(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		slog.InfoContext(r.Context(), "inside the handler")
		w.WriteHeader(http.StatusCreated)
	}))

	req := httptest.NewRequest(http.MethodPost, "/tickets?q=secret-search", nil)
	req.Header.Set("X-Request-ID", "forged")
	rec := httptest.NewRecorder()

	handler.ServeHTTP(rec, req)

	id := rec.Header().Get("X-Request-ID")
	if id == "" || id == "forged" {
		t.Fatalf("X-Request-ID = %q, want a new ID", id)
	}

	records := logRecords(t, logs)
	if len(records) != 2 {
		t.Fatalf("got %d records, want 2: %v", len(records), records)
	}

	for _, record := range records {
		if record["request_id"] != id {
			t.Errorf("request_id = %v, want %s", record["request_id"], id)
		}
	}

	request := records[1]

	if request["msg"] != "request" || request["level"] != "INFO" || request["method"] != "POST" ||
		request["path"] != "/tickets" || request["status"] != float64(http.StatusCreated) {
		t.Errorf("unexpected request record: %v", request)
	}

	if _, ok := request["duration_ms"].(float64); !ok {
		t.Errorf("duration_ms = %v, want a number", request["duration_ms"])
	}

	if strings.Contains(logs.String(), "secret-search") {
		t.Error("the query string was logged")
	}
}

func TestRequestLog_Levels(t *testing.T) {
	tests := []struct {
		name   string
		method string
		target string
		status int
		// want is empty when nothing should be logged.
		want string
	}{
		{name: "health check", method: http.MethodGet, target: "/health", status: http.StatusOK},
		{name: "preflight", method: http.MethodOptions, target: "/tickets", status: http.StatusNoContent},
		{name: "client error", method: http.MethodGet, target: "/tickets", status: http.StatusBadRequest, want: "INFO"},
		{name: "server error", method: http.MethodGet, target: "/health", status: http.StatusInternalServerError, want: "ERROR"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			logs := captureLogs(t)
			handler := RequestLog(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(tt.status)
			}))

			handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(tt.method, tt.target, nil))

			records := logRecords(t, logs)

			if tt.want == "" {
				if len(records) != 0 {
					t.Errorf("got %v, want no records", records)
				}

				return
			}

			if len(records) != 1 || records[0]["level"] != tt.want {
				t.Errorf("got %v, want one %s record", records, tt.want)
			}
		})
	}
}

func TestRecover_AnswersPanicWithJSON(t *testing.T) {
	logs := captureLogs(t)
	handler := RequestLog(Recover(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		panic("boom")
	})))
	rec := httptest.NewRecorder()

	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/tickets", nil))

	if rec.Code != http.StatusInternalServerError {
		t.Errorf("status = %d, want 500", rec.Code)
	}

	if got, want := rec.Body.String(), "{\"error\":\"internal server error\"}\n"; got != want {
		t.Errorf("body = %q, want %q", got, want)
	}

	records := logRecords(t, logs)
	if len(records) != 2 {
		t.Fatalf("got %d records, want 2: %v", len(records), records)
	}

	if records[0]["panic"] != "boom" || records[0]["request_id"] == nil || records[0]["stack"] == "" {
		t.Errorf("unexpected panic record: %v", records[0])
	}

	if records[1]["status"] != float64(http.StatusInternalServerError) {
		t.Errorf("request record status = %v, want 500", records[1]["status"])
	}
}

func TestRecover_AbortsWhenTheResponseAlreadyStarted(t *testing.T) {
	captureLogs(t)
	handler := Recover(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
		panic("boom")
	}))

	defer func() {
		if value := recover(); value != http.ErrAbortHandler {
			t.Errorf("recovered %v, want http.ErrAbortHandler", value)
		}
	}()

	handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/", nil))
}
