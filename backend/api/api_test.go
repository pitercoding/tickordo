package api

import (
	"net/http"
	"net/http/httptest"
	"os"
	"regexp"
	"slices"
	"strings"
	"testing"

	"gopkg.in/yaml.v3"
)

// The specification is written by hand, so this keeps its operations equal to
// the routes the API registers.
func TestSpecificationDocumentsEveryRoute(t *testing.T) {
	var document struct {
		Paths map[string]map[string]any `yaml:"paths"`
	}

	if err := yaml.Unmarshal(specification, &document); err != nil {
		t.Fatalf("openapi.yaml is not valid YAML: %v", err)
	}

	var documented []string

	for path, item := range document.Paths {
		for key := range item {
			if key == "parameters" {
				continue
			}

			documented = append(documented, strings.ToUpper(key)+" "+path)
		}
	}

	source, err := os.ReadFile("../internal/routes/routes.go")
	if err != nil {
		t.Fatalf("failed to read the routes: %v", err)
	}

	var registered []string

	for _, match := range regexp.MustCompile(`mux\.Handle(?:Func)?\("([A-Z]+ [^"]+)"`).FindAllStringSubmatch(string(source), -1) {
		// The documentation routes do not document themselves.
		if route := match[1]; !strings.HasPrefix(route, "GET /docs") && route != "GET /openapi.yaml" {
			registered = append(registered, route)
		}
	}

	slices.Sort(documented)
	slices.Sort(registered)

	if !slices.Equal(documented, registered) {
		t.Errorf("documented operations:\n%q\nregistered routes:\n%q", documented, registered)
	}
}

func TestHandlers(t *testing.T) {
	tests := []struct {
		name        string
		handler     http.HandlerFunc
		contentType string
		contains    string
	}{
		{name: "specification", handler: Specification, contentType: "application/yaml; charset=utf-8", contains: "openapi: 3.0.3"},
		{name: "page", handler: Page, contentType: "text/html; charset=utf-8", contains: `src="/docs/init.js"`},
		{name: "script", handler: Script, contentType: "text/javascript; charset=utf-8", contains: `url: "/openapi.yaml"`},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rec := httptest.NewRecorder()

			tt.handler(rec, httptest.NewRequest(http.MethodGet, "/", nil))

			if rec.Code != http.StatusOK {
				t.Errorf("status = %d, want 200", rec.Code)
			}

			if got := rec.Header().Get("Content-Type"); got != tt.contentType {
				t.Errorf("Content-Type = %q, want %q", got, tt.contentType)
			}

			if !strings.Contains(rec.Body.String(), tt.contains) {
				t.Errorf("body does not contain %q", tt.contains)
			}
		})
	}
}
