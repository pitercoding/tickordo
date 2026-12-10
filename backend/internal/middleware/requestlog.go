package middleware

import (
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"runtime/debug"
	"time"

	"github.com/google/uuid"
	"github.com/pitercoding/tickordo/internal/logging"
)

// requestIDHeader lets a client report which request failed.
const requestIDHeader = "X-Request-ID"

// RequestLog gives every request a new ID, returns it in the X-Request-ID
// header and logs the outcome once the request is served. Only the path is
// logged, since query strings can carry what a user searched for.
func RequestLog(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()

		// An ID sent by the client is ignored, so it cannot forge log entries.
		id := uuid.NewString()
		w.Header().Set(requestIDHeader, id)

		r = r.WithContext(logging.WithRequestID(r.Context(), id))
		recorder := &statusRecorder{ResponseWriter: w}

		// Deferred so that aborted requests are logged too.
		defer func() {
			slog.LogAttrs(r.Context(), requestLevel(r, recorder.Status()), "request",
				slog.String("method", r.Method),
				slog.String("path", r.URL.Path),
				slog.Int("status", recorder.Status()),
				slog.Int64("duration_ms", time.Since(start).Milliseconds()),
			)
		}()

		next.ServeHTTP(recorder, r)
	})
}

// requestLevel hides routine health checks and preflights, which would
// otherwise be most of the log.
func requestLevel(r *http.Request, status int) slog.Level {
	switch {
	case status >= http.StatusInternalServerError:
		return slog.LevelError
	case r.URL.Path == "/health" || r.Method == http.MethodOptions:
		return slog.LevelDebug
	default:
		return slog.LevelInfo
	}
}

// Recover turns a panic in next into a logged JSON 500 response.
func Recover(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		recorder := &statusRecorder{ResponseWriter: w}

		defer func() {
			value := recover()
			if value == nil {
				return
			}

			// net/http uses this value to abort a response on purpose.
			if err, ok := value.(error); ok && errors.Is(err, http.ErrAbortHandler) {
				panic(value)
			}

			slog.ErrorContext(r.Context(), "panic while serving a request",
				"panic", fmt.Sprint(value),
				"stack", string(debug.Stack()),
			)

			// Part of the response was already sent, so the only honest
			// outcome is to cut the connection.
			if recorder.status != 0 {
				panic(http.ErrAbortHandler)
			}

			writeJSONError(w, "internal server error", http.StatusInternalServerError)
		}()

		next.ServeHTTP(recorder, r)
	})
}

// statusRecorder remembers the status code sent through it.
type statusRecorder struct {
	http.ResponseWriter

	// status is zero until the response headers are sent.
	status int
}

func (r *statusRecorder) WriteHeader(status int) {
	if r.status == 0 {
		r.status = status
	}

	r.ResponseWriter.WriteHeader(status)
}

func (r *statusRecorder) Write(body []byte) (int, error) {
	if r.status == 0 {
		r.status = http.StatusOK
	}

	return r.ResponseWriter.Write(body)
}

// Status is the code the client receives; net/http sends 200 when a handler
// writes nothing.
func (r *statusRecorder) Status() int {
	if r.status == 0 {
		return http.StatusOK
	}

	return r.status
}

// Unwrap lets http.ResponseController reach the underlying writer.
func (r *statusRecorder) Unwrap() http.ResponseWriter {
	return r.ResponseWriter
}
