// Package api serves the OpenAPI specification and its Swagger UI page.
package api

import (
	_ "embed"
	"log/slog"
	"net/http"
)

var (
	//go:embed openapi.yaml
	specification []byte

	//go:embed docs.html
	page []byte

	//go:embed init.js
	script []byte
)

// contentSecurityPolicy limits the documentation page to this server and the
// CDN that hosts Swagger UI, which also sets inline styles.
const contentSecurityPolicy = "default-src 'none'; " +
	"script-src 'self' https://cdn.jsdelivr.net; " +
	"style-src https://cdn.jsdelivr.net 'unsafe-inline'; " +
	"img-src 'self' data:; " +
	"connect-src 'self'; " +
	"frame-ancestors 'none'"

// Specification serves the OpenAPI document.
func Specification(w http.ResponseWriter, _ *http.Request) {
	serve(w, "application/yaml; charset=utf-8", specification)
}

// Page serves Swagger UI.
func Page(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Security-Policy", contentSecurityPolicy)
	serve(w, "text/html; charset=utf-8", page)
}

// Script starts Swagger UI.
func Script(w http.ResponseWriter, _ *http.Request) {
	serve(w, "text/javascript; charset=utf-8", script)
}

func serve(w http.ResponseWriter, contentType string, body []byte) {
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("X-Content-Type-Options", "nosniff")

	// The status code is sent with the first write, so an error can only be logged.
	if _, err := w.Write(body); err != nil {
		slog.Warn("failed to write API documentation", "error", err)
	}
}
