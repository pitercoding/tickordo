package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/joho/godotenv"
	"github.com/pitercoding/tickordo/internal/ai"
	"github.com/pitercoding/tickordo/internal/config"
	"github.com/pitercoding/tickordo/internal/database"
	"github.com/pitercoding/tickordo/internal/handlers"
	"github.com/pitercoding/tickordo/internal/logging"
	"github.com/pitercoding/tickordo/internal/middleware"
	"github.com/pitercoding/tickordo/internal/ratelimit"
	"github.com/pitercoding/tickordo/internal/repositories"
	"github.com/pitercoding/tickordo/internal/routes"
	"github.com/pitercoding/tickordo/internal/services"
)

const (
	// connectTimeout limits how long startup waits for PostgreSQL.
	connectTimeout = 10 * time.Second

	// shutdownTimeout is longer than the OpenAI analyze timeout so an
	// in-flight triage can complete before the process exits.
	shutdownTimeout = 70 * time.Second
)

func main() {
	slog.SetDefault(logging.New(os.Stdout))

	// Load environment variables from the .env file.
	if err := godotenv.Load("../.env"); err != nil {
		slog.Warn(".env file not loaded", "error", err)
	}

	// Load the application configuration and fail fast when it is incomplete.
	cfg, err := config.Load()
	if err != nil {
		fatal("invalid configuration", err)
	}

	// Bound the startup connection so an unreachable database cannot hang the app.
	connectCtx, cancelConnect := context.WithTimeout(context.Background(), connectTimeout)
	defer cancelConnect()

	// Connect to the PostgreSQL database.
	db, err := database.Connect(connectCtx, cfg.DatabaseURL)
	if err != nil {
		fatal("failed to connect to database", err)
	}
	defer db.Close()

	slog.Info("database connection established")

	// Initialize the ticket repository.
	ticketRepository := repositories.NewTicketRepository(db)

	// Initialize the ticket service.
	ticketService := services.NewTicketService(ticketRepository)

	// Initialize the ticket HTTP handler.
	ticketHandler := handlers.NewTicketHandler(ticketService)

	// Initialize the OpenAI client using the API key from the environment.
	openAIClient := ai.NewOpenAIClient(cfg.OpenAIAPIKey)

	// Initialize the AI analyzer responsible for analyzing support tickets.
	ticketAnalyzer := ai.NewOpenAIAnalyzer(openAIClient, cfg.OpenAIModel, cfg.OpenAIReasoningEffort)

	// Create the global triage quota once, so every client shares it for
	// the lifetime of the process.
	triageQuota, err := ratelimit.NewGlobal(cfg.TriageGlobalLimit, cfg.TriageGlobalWindow)
	if err != nil {
		fatal("failed to create triage global limiter", err)
	}

	// Bound OpenAI usage: limit concurrent analyses and take from the
	// global quota before each call.
	limitedAnalyzer, err := services.NewLimitedAnalyzer(ticketAnalyzer, triageQuota, cfg.TriageMaxConcurrent)
	if err != nil {
		fatal("failed to create limited ticket analyzer", err)
	}

	// Initialize the ticket triage repository.
	ticketTriageRepository := repositories.NewTicketTriageRepository(db)

	// Initialize the ticket triage service.
	ticketTriageService := services.NewTicketTriageService(
		ticketRepository,
		ticketTriageRepository,
		limitedAnalyzer,
	)

	// Initialize the ticket triage HTTP handler.
	ticketTriageHandler := handlers.NewTicketTriageHandler(ticketTriageService)

	// Initialize the dashboard repository.
	dashboardRepository := repositories.NewDashboardRepository(db)

	// Initialize the dashboard service.
	dashboardService := services.NewDashboardService(dashboardRepository)

	// Initialize the dashboard HTTP handler.
	dashboardHandler := handlers.NewDashboardHandler(dashboardService)

	// Create the ticket creation limiter once, so its counters are shared by
	// every request for the lifetime of the process.
	createTicketLimiter, err := ratelimit.New(cfg.TicketsRateLimit, cfg.TicketsRateWindow)
	if err != nil {
		fatal("failed to create ticket rate limiter", err)
	}

	// Create the triage limiter once as well. It is separate from the ticket
	// creation limiter, so each route has its own quota per client.
	triageLimiter, err := ratelimit.New(cfg.TriageRateLimit, cfg.TriageRateWindow)
	if err != nil {
		fatal("failed to create triage rate limiter", err)
	}

	// Create the HTTP router.
	mux := http.NewServeMux()

	// Register all application routes.
	routes.RegisterRoutes(
		mux,
		ticketHandler,
		ticketTriageHandler,
		dashboardHandler,
		routes.RateLimits{
			CreateTicket: middleware.RateLimit(createTicketLimiter, cfg.TrustedProxies),
			TriageTicket: middleware.RateLimit(triageLimiter, cfg.TrustedProxies),
		},
	)

	// CORS wraps the router, so preflights are answered before reaching the
	// rate limiter and 429 responses still carry the CORS headers. Recover sits
	// outside both, and RequestLog outside everything, so it sees the final status.
	handler := middleware.RequestLog(middleware.Recover(middleware.CORS(cfg.CORSAllowedOrigin, mux)))

	// Configure the HTTP server with timeouts so slow clients cannot hold
	// connections open forever. WriteTimeout must stay above the OpenAI
	// analyze timeout, otherwise triage responses would be cut off.
	server := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      90 * time.Second,
		IdleTimeout:       60 * time.Second,
		// Errors from net/http itself use the same format.
		ErrorLog: slog.NewLogLogger(slog.Default().Handler(), slog.LevelError),
	}

	// Stop the server gracefully on Ctrl+C or SIGTERM (e.g. docker stop).
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	// Start the HTTP server in the background so main can wait for a signal.
	serverErr := make(chan error, 1)

	go func() {
		slog.Info("Tickordo API running", "port", cfg.Port)
		serverErr <- server.ListenAndServe()
	}()

	select {
	case err := <-serverErr:
		// ListenAndServe only returns here on failure (e.g. port already in use).
		fatal("server failed", err)
	case <-ctx.Done():
		slog.Info("shutting down server")
	}

	// Give in-flight requests (including OpenAI triage calls) time to finish.
	shutdownCtx, cancelShutdown := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancelShutdown()

	if err := server.Shutdown(shutdownCtx); err != nil {
		slog.Error("server shutdown failed", "error", err)
		return
	}

	slog.Info("server stopped")
}

// fatal logs an error that makes the server unable to run, then exits.
func fatal(message string, err error) {
	slog.Error(message, "error", err)
	os.Exit(1)
}
