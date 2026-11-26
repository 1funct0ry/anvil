# 02 — High-Throughput Network Services and APIs Practice Problems

A curated set of **20 day-sized practice problems** for basic-to-intermediate Go programmers, mapped directly to **Section 2: High-Throughput Network Services and APIs** in [TOC.md](./TOC.md).

Each problem is designed to:
- Be **solvable in a single day** (~2–6 hours including tests).
- Target **one specific networking, HTTP, RPC, or API-engineering concept**.
- Build practical fluency with `net/http`, `net`, `encoding/json`, `crypto/tls`, `httptest`, streaming I/O, low-allocation hot paths, and production resilience patterns.

> [!TIP]
> **Golden Rule for Every Problem:** Test network handlers in-process with `net/http/httptest` (or `net.Pipe()` / `bufconn`) so tests are fast and deterministic, and always run `go test -race ./...` to catch handler/connection concurrency bugs.

---

## Progression Overview

| Tier | Focus Area | Problems | Level |
|---|---|---|---|
| **Tier 1** | Core HTTP Routing, JSON & Streaming I/O | #1 – #5 | Basic |
| **Tier 2** | Resilient Clients, Timeouts, TLS & Low-Allocation Hot Paths | #6 – #10 | Basic → Intermediate |
| **Tier 3** | Real-Time Messaging, Rate Limiting, Auth & Batching | #11 – #15 | Intermediate |
| **Tier 4** | Raw TCP Framing, gRPC, Backpressure & Observability | #16 – #20 | Intermediate |

---

## Tier 1: Core HTTP Routing, JSON & Streaming I/O

### 1. RESTful Book Catalog with Go 1.22+ `http.ServeMux`
- **Level:** Basic
- **Target Concept:** Method-and-path routing (`METHOD /path/{param}`) and `r.PathValue` in standard-library `net/http.ServeMux`
- **Sub-class from TOC:** REST microservices
- **Problem Statement:**
  Build a small in-memory REST API for a book catalog supporting `GET /books`, `POST /books`, `GET /books/{id}`, `PUT /books/{id}`, and `DELETE /books/{id}` using only the Go standard library (`net/http`, Go 1.22+ enhanced `ServeMux`). Return `201 Created` with a `Location` header on creation, `404 Not Found` for missing IDs, and automatic `405 Method Not Allowed` for unsupported methods.
- **Key Constraints & Acceptance Criteria:**
  - Use Go 1.22+ `ServeMux` route patterns (e.g., `"GET /books/{id}"`) rather than manual `strings.TrimPrefix` parsing or third-party routers.
  - Protect the in-memory store for concurrent HTTP requests.
  - Write table-driven tests using `httptest.NewRequest` and `httptest.NewRecorder` covering happy paths, missing IDs (`404`), and wrong HTTP methods (`405` + `Allow` header).

---

### 2. Strict JSON API Decoder & Structured Error Responder
- **Level:** Basic
- **Target Concept:** Hardened `encoding/json` request parsing (`http.MaxBytesReader`, `DisallowUnknownFields`, trailing-data check) and uniform JSON error payloads
- **Sub-class from TOC:** REST microservices
- **Problem Statement:**
  Implement a reusable `DecodeJSON[T any](w http.ResponseWriter, r *http.Request, maxBytes int64) (T, error)` helper and an `Order` creation endpoint (`POST /orders`). Reject oversized bodies (`413 Payload Too Large`), missing/wrong `Content-Type` (`415 Unsupported Media Type`), unknown JSON fields, syntax/type errors with field-level messages (`400 Bad Request`), and trailing garbage after the first JSON object.
- **Key Constraints & Acceptance Criteria:**
  - Wrap `r.Body` with `http.MaxBytesReader` and inspect `*http.MaxBytesError` via `errors.As`.
  - Enable `dec.DisallowUnknownFields()` and verify a second `dec.Decode(&struct{}{})` returns `io.EOF` so `{...}{...}` payloads are rejected.
  - Serialize errors in a consistent RFC 9457-style struct (`type`, `title`, `status`, `detail`) with `Content-Type: application/problem+json`.

---

### 3. Composable HTTP Middleware Chain & Status Recorder
- **Level:** Basic
- **Target Concept:** The `func(http.Handler) http.Handler` middleware pattern, `http.ResponseWriter` wrapping, and panic recovery
- **Sub-class from TOC:** REST microservices
- **Problem Statement:**
  Build a middleware stack (`Chain(h http.Handler, mws ...Middleware) http.Handler`) containing three independent middlewares:
  1. **Request ID:** Reads `X-Request-ID` or generates one, stores it in `r.Context()`, and echoes it on the response header.
  2. **Access Logger:** Wraps `http.ResponseWriter` to capture the HTTP status code and response byte count, then logs method, path, status, bytes, and latency.
  3. **Panic Recovery:** Catches panics in downstream handlers, logs the stack trace, and returns `500 Internal Server Error` (unless headers were already written).
- **Key Constraints & Acceptance Criteria:**
  - Ensure the wrapped `ResponseWriter` defaults captured status to `200` if the handler calls `Write()` without calling `WriteHeader()`, and ignores duplicate `WriteHeader()` calls.
  - Implement `Unwrap() http.ResponseWriter` on the wrapper so `http.ResponseController` (Go 1.20+) still accesses underlying interfaces (`Flusher`, `Hijacker`).
  - Write unit tests verifying execution order, status capture on implicit `200`, and recovery from a panicking handler.

---

### 4. Embedded Static Server with `ETag` Conditional Caching
- **Level:** Basic
- **Target Concept:** Embedding static assets (`embed.FS`), `ETag` generation, and HTTP conditional requests (`If-None-Match` -> `304 Not Modified`)
- **Sub-class from TOC:** High-throughput HTTP asset delivery
- **Problem Statement:**
  Embed a small directory of static assets (`index.html`, `app.js`, `styles.css`) into your binary using `//go:embed`, serve them with `http.FileServerFS`, and add an `ETag` middleware that computes a weak/strong hash per asset (cached at startup) and short-circuits matching `If-None-Match` requests with `304 Not Modified` and an empty body.
- **Key Constraints & Acceptance Criteria:**
  - Set `Cache-Control` and `ETag` headers before calling `WriteHeader(http.StatusNotModified)`.
  - Handle quoted ETags and comma-separated `If-None-Match` values cleanly.
  - Verify via `httptest` that the first `GET` returns `200` with body + `ETag`, and a second `GET` with `If-None-Match` returns `304` with zero body bytes.

---

### 5. Streaming NDJSON Exporter & Bounded Chunked Uploader
- **Level:** Basic
- **Target Concept:** Constant-memory HTTP streaming with `io.Reader`, `bufio.Scanner`, and `http.Flusher`
- **Sub-class from TOC:** Webhook ingestion and high-volume event collectors
- **Problem Statement:**
  Build an HTTP service with two streaming endpoints that process 100,000+ records without buffering the entire dataset in memory:
  1. `POST /ingest`: Reads a stream of newline-delimited JSON (`application/x-ndjson`) events directly from `r.Body`, validates each line, counts valid vs. invalid lines, and returns a summary JSON object.
  2. `GET /export`: Streams records out one JSON line at a time, flushing periodically via `http.Flusher`.
- **Key Constraints & Acceptance Criteria:**
  - Never call `io.ReadAll(r.Body)` or allocate a slice holding all 100,000 records.
  - Configure `bufio.Scanner` (or `bufio.Reader`) with an explicit max line size so malformed megabyte-long lines fail gracefully.
  - Write a test streaming 50,000 events through an `io.Pipe()` into `httptest.NewServer` and verify constant low heap allocation.

---

## Tier 2: Resilient Clients, Timeouts, TLS & Low-Allocation Hot Paths

### 6. Slowloris-Proof HTTP Server & Connection-Pooled Client
- **Level:** Basic → Intermediate
- **Target Concept:** Configuring `http.Server` timeouts and tuning `http.Transport` connection pooling
- **Sub-class from TOC:** High-throughput network reliability
- **Problem Statement:**
  Build a server factory `NewHardenedServer(addr string, h http.Handler) *http.Server` with explicit `ReadHeaderTimeout`, `ReadTimeout`, `WriteTimeout`, `IdleTimeout`, and `MaxHeaderBytes`, paired with a high-throughput client factory `NewPooledClient()` with tuned `MaxIdleConns`, `MaxIdleConnsPerHost`, `IdleConnTimeout`, and `DialContext` timeout.
- **Key Constraints & Acceptance Criteria:**
  - Write a "slow header" test using a raw `net.Dial` TCP connection that sends `GET / HTTP/1.1\r\n` and pauses without finishing headers, proving the server closes the connection shortly after `ReadHeaderTimeout`.
  - Write a test against `httptest.NewServer` using `httptrace.ClientTrace` (`GotConn` with `Reused: true`) proving the pooled client reuses keep-alive TCP connections across sequential and concurrent requests.
  - Remember to always drain and close `resp.Body` (`io.Copy(io.Discard, resp.Body)`) so connections return to the pool.

---

### 7. Idempotent Retry `http.RoundTripper` with Jittered Backoff
- **Level:** Basic → Intermediate
- **Target Concept:** Custom `http.RoundTripper` client middleware, retry safety (`GET`/`HEAD`/`Idempotency-Key`), and `Retry-After` handling
- **Sub-class from TOC:** Microservice client resilience
- **Problem Statement:**
  Implement a `RetryTransport` wrapping `http.RoundTripper` that automatically retries transient failures (`429`, `502`, `503`, `504`, and temporary network errors) using exponential backoff with full jitter, while respecting `Retry-After` headers (both delta-seconds and HTTP-date formats) and `req.Context()`.
- **Key Constraints & Acceptance Criteria:**
  - Only retry idempotent methods (`GET`, `HEAD`, `OPTIONS`, `PUT`, `DELETE`) or `POST` requests carrying an `Idempotency-Key` header—never blindly retry unkeyed `POST` mutations.
  - Use `req.GetBody` to rewind the request body before each retry attempt; do not mutate the caller's original `*http.Request` (`req.Clone(req.Context())`).
  - Use `select` on `time.After(wait)` and `req.Context().Done()` so cancelled callers abort immediately rather than sleeping through backoff.

---

### 8. Mutual TLS (mTLS) Service & In-Memory PKI Test Harness
- **Level:** Intermediate
- **Target Concept:** `crypto/tls` server/client certificate verification (`tls.RequireAndVerifyClientCert`, `x509.CertPool`)
- **Sub-class from TOC:** Authentication services & secure microservice transport
- **Problem Statement:**
  Build an mTLS-authenticated HTTP server and matching `http.Client` that verifies client identity from the peer X.509 certificate (`r.TLS.PeerCertificates[0].Subject.CommonName`) and exposes it to handlers via context. Write a self-contained test helper that generates a CA, a server cert (with `127.0.0.1` SAN), and two client certs (one valid, one signed by an untrusted CA) entirely in memory using `crypto/ecdsa` and `crypto/x509`.
- **Key Constraints & Acceptance Criteria:**
  - Enforce `MinVersion: tls.VersionTLS13` (or `tls.VersionTLS12` with strong cipher suites) on `tls.Config`.
  - Do **not** commit static `.pem` key fixtures or disable verification with `InsecureSkipVerify: true`.
  - Verify in tests: valid client cert succeeds (`200 OK` with expected CN), missing client cert fails handshake, and untrusted-CA client cert is rejected.

---

### 9. HMAC-Signed Webhook Receiver & Replay Guard
- **Level:** Intermediate
- **Target Concept:** Cryptographic payload signing (`crypto/hmac`, `sha256`, `hmac.Equal`), timestamp tolerance, and replay prevention
- **Sub-class from TOC:** Webhook ingestion and high-volume event collectors
- **Problem Statement:**
  Implement a webhook receiver `POST /webhooks/github-style` that expects headers `X-Signature-256: sha256=<hex>` and `X-Timestamp: <unix-seconds>` along with a delivery ID `X-Delivery-ID`. Verify the HMAC-SHA256 over `"<timestamp>.<body>"` in constant time, reject timestamps older than 5 minutes, reject duplicate `X-Delivery-ID`s within the window, and acknowledge valid webhooks immediately with `202 Accepted`.
- **Key Constraints & Acceptance Criteria:**
  - Read the raw request body once (bounded by `MaxBytesReader`) before computing the HMAC, and compare MACs with `hmac.Equal` (never `==`).
  - Store seen delivery IDs with expiration timestamps and purge expired entries so memory does not grow unboundedly.
  - Test tampered bodies, invalid hex signatures, expired timestamps, replayed delivery IDs (`409 Conflict` or `200` idempotent ack—document your contract), and valid requests.

---

### 10. Zero-Allocation JSON Hot Path with `sync.Pool`
- **Level:** Intermediate
- **Target Concept:** Reducing heap allocations and GC pressure on high-RPS HTTP handlers using `sync.Pool`
- **Sub-class from TOC:** High-throughput APIs & predictable tail latency
- **Problem Statement:**
  Create an HTTP endpoint `POST /events/transform` that validates and re-serializes high-frequency telemetry payloads. Implement both a baseline handler (allocating a fresh `bytes.Buffer` / `json.Marshal` per request) and an optimized handler pooling `bytes.Buffer`s via `sync.Pool` (`Reset()` before returning, discarding oversized buffers >64 KB so the pool doesn't pin giant slabs).
- **Key Constraints & Acceptance Criteria:**
  - Never retain a reference to a pooled buffer's underlying `buf.Bytes()` slice after returning the buffer to the pool (`w.Write` copies or completes synchronously before `pool.Put`).
  - Write a `go test -bench=. -benchmem` benchmark comparing `B/op` and `allocs/op` between the baseline and pooled handlers.
  - Verify correctness under `go test -race ./...` with concurrent callers sending varying payload sizes (including >64 KB spikes).

---

## Tier 3: Real-Time Messaging, Rate Limiting, Auth & Batching

### 11. Server-Sent Events (SSE) Live Feed with `Last-Event-ID` Resume
- **Level:** Intermediate
- **Target Concept:** Unidirectional HTTP streaming (`text/event-stream`), `http.Flusher` / `http.ResponseController`, and client disconnect cleanup
- **Sub-class from TOC:** Real-time messaging backends (SSE)
- **Problem Statement:**
  Build an SSE endpoint `GET /events` that streams numbered events (`id: <seq>\nevent: metric\ndata: <json>\n\n`) to connected clients in real time. Keep a bounded ring buffer of the last 100 published events so a client reconnecting with `Last-Event-ID` receives missed events before switching to live updates.
- **Key Constraints & Acceptance Criteria:**
  - Set `Content-Type: text/event-stream`, `Cache-Control: no-cache`, and flush after every event (and periodic `: keepalive\n\n` comments).
  - Exit the handler goroutine cleanly as soon as `r.Context().Done()` fires, unregistering the client from the hub.
  - Write an end-to-end test using `httptest.NewServer` + `http.Get` reading live events with `bufio.Scanner`, disconnecting, reconnecting with `Last-Event-ID`, and asserting seamless catch-up.

---

### 12. WebSocket Broadcast Room with Ping/Pong Heartbeats
- **Level:** Intermediate
- **Target Concept:** Full-duplex WebSocket lifecycle, concurrent read/write separation, and heartbeat deadlines
- **Sub-class from TOC:** Real-time messaging backends (WebSockets)
- **Problem Statement:**
  Build a multi-room WebSocket server (`/ws/{room}`) using `github.com/coder/websocket` (or `github.com/gorilla/websocket`) where clients send JSON chat messages and receive broadcasts for their room. Give each connection a single writer loop (since WebSocket connections do not allow concurrent writes), enforce read/write timeouts, and run a periodic `Ping` heartbeat that drops dead connections.
- **Key Constraints & Acceptance Criteria:**
  - Separate connection reading (`readPump`) from connection writing (`writePump` fed by a bounded outbound channel) so a slow client never stalls broadcasts to the room.
  - Enforce a max message size limit and clean close handshake (`StatusNormalClosure` / `StatusGoingAway`).
  - Write an integration test spinning up an `httptest.NewServer`, connecting 3 WebSocket clients across 2 rooms, and verifying room isolation, broadcast delivery, and abrupt-disconnect cleanup.

---

### 13. Per-Client Sliding-Window HTTP Rate Limiter Middleware
- **Level:** Intermediate
- **Target Concept:** HTTP rate limiting (`429 Too Many Requests`, `X-RateLimit-*` headers), `netip.Addr` IP parsing, and TTL cleanup
- **Sub-class from TOC:** Rate limiters & API gateway protection
- **Problem Statement:**
  Implement a per-client-IP rate limiting middleware using a sliding-window counter (or token bucket) keyed by `netip.Addr`. Extract the client IP safely from `r.RemoteAddr` (or a configurable trusted-proxy `X-Forwarded-For` header), set `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset` on every response, and return `429 Too Many Requests` with `Retry-After` when exceeded.
- **Key Constraints & Acceptance Criteria:**
  - Use `net/netip.ParseAddrPort` / `netip.ParseAddr` (zero-allocation value types) rather than `net.SplitHostPort` string manipulation everywhere, and strip ports properly.
  - Run a background cleanup (or lazy eviction with injectable clock) to remove idle client entries after a TTL so memory stays bounded.
  - Test multiple distinct client IPs independently, burst exhaustion -> `429`, and quota recovery after the window advances.

---

### 14. HMAC Bearer Token Auth & Cookie Session Service
- **Level:** Intermediate
- **Target Concept:** Stateless signed tokens (HMAC-SHA256 + base64url), secure `http.Cookie` flags, and request-context principal injection
- **Sub-class from TOC:** Authentication services and session stores
- **Problem Statement:**
  Build an auth package + endpoints (`POST /login`, `POST /logout`, `GET /me`) that supports issuing and verifying compact HMAC-SHA256 signed tokens (`<base64url-header>.<base64url-claims>.<base64url-sig>`) delivered either via `Authorization: Bearer <token>` or an `HttpOnly`, `SameSite=Lax`, `Secure` session cookie. Add an `RequireAuth` middleware that validates expiration (`exp`), verifies the signature, and attaches the authenticated `Principal` to `r.Context()` via an unexported context key type.
- **Key Constraints & Acceptance Criteria:**
  - Use an unexported `type ctxKey struct{}` for context keys to prevent cross-package collisions.
  - Reject expired tokens, malformed segments, and invalid signatures with `401 Unauthorized` + `WWW-Authenticate: Bearer` header.
  - Support an injectable clock (`func() time.Time`) so token expiration tests run instantaneously without `time.Sleep`.

---

### 15. Micro-Batched DataLoader Endpoint (N+1 Eliminator)
- **Level:** Intermediate
- **Target Concept:** Request-window micro-batching for GraphQL/REST fan-out lookups to eliminate N+1 database round-trips
- **Sub-class from TOC:** GraphQL and microservice APIs
- **Problem Statement:**
  Simulate a `/feed` endpoint that renders 20 posts, each needing its author's `User` profile (with duplicate author IDs). Build a `UserLoader` with `Load(ctx context.Context, id string) (User, error)` backed by a batch fetch function `BatchGetUsers(ctx, ids []string) (map[string]User, error)`. Coalesce concurrent `Load` calls arriving within a short window (e.g., 5ms or max batch size 50) into a single deduplicated `BatchGetUsers` call and dispatch individual results/errors back to each caller.
- **Key Constraints & Acceptance Criteria:**
  - Verify via a call counter in tests that rendering a 20-post feed with 5 unique authors triggers **1** `BatchGetUsers` call (with 5 deduplicated IDs), not 20 sequential calls.
  - Handle partial failures (e.g., 1 missing user ID returns `ErrNotFound` only to callers requesting that ID, while others succeed).
  - Respect individual caller `ctx.Done()` if a caller cancels before the batch finishes.

---

## Tier 4: Raw TCP Framing, gRPC, Backpressure & Observability

### 16. Length-Prefixed Binary TCP Protocol Server (`net.Listener`)
- **Level:** Intermediate
- **Target Concept:** Custom TCP wire framing (`encoding/binary`, `io.ReadFull`), handling partial reads/coalesced frames, and `net.Conn` deadlines
- **Sub-class from TOC:** High-throughput network services & custom binary protocols
- **Problem Statement:**
  Build a raw TCP key-value/echo server over `net.Listen("tcp", ...)` using a binary frame format: `[4-byte big-endian uint32 payload length][1-byte op code][N-byte payload]`. Support `PING`, `SET <k>=<v>`, and `GET <k>` operations, reject frames exceeding `maxFrameSize` (e.g., 1 MB) immediately, and enforce idle read/write deadlines per connection.
- **Key Constraints & Acceptance Criteria:**
  - Always use `io.ReadFull` for headers and payload bodies—never assume a single `conn.Read()` returns a complete frame.
  - Write tests using `net.Pipe()` (or localhost TCP) that deliberately **fragment a single frame across 1-byte writes** and **coalesce 3 frames into one write**, verifying both parse identically.
  - Ensure `Close()` shuts down the listener and waits for active connection goroutines to exit cleanly.

---

### 17. Unary & Server-Streaming gRPC Service with Interceptors
- **Level:** Intermediate
- **Target Concept:** Protocol Buffers service contracts, `google.golang.org/grpc` unary & server-streaming RPCs, status codes, and `bufconn` testing
- **Sub-class from TOC:** gRPC microservices
- **Problem Statement:**
  Define a `.proto` contract for a `PriceTickerService` with:
  1. `GetPrice(GetPriceRequest) returns (PriceQuote)` (unary RPC returning `codes.InvalidArgument` on empty symbol and `codes.NotFound` on unknown symbol).
  2. `StreamPrices(StreamPricesRequest) returns (stream PriceQuote)` (server-streaming RPC pushing updates until `stream.Context().Done()`).
  Add a unary + stream server interceptor that logs RPC method, duration, and gRPC status code, and rejects requests missing an `x-api-key` metadata header (`codes.Unauthenticated`).
- **Key Constraints & Acceptance Criteria:**
  - Use `google.golang.org/grpc/status` and `codes` rather than plain `errors.New` so clients receive structured gRPC error codes.
  - Test both RPCs and interceptors entirely in-memory using `google.golang.org/grpc/test/bufconn` (no open TCP ports needed).
  - Verify that cancelling the client stream context terminates the server streaming goroutine immediately.

---

### 18. High-Volume Event Collector with Bounded Queue & Load Shedding
- **Level:** Intermediate
- **Target Concept:** Decoupling HTTP ingestion from downstream batch sinks via bounded buffers and `503` backpressure
- **Sub-class from TOC:** Webhook ingestion and high-volume event collectors
- **Problem Statement:**
  Build a telemetry collector endpoint `POST /v1/events` that accepts JSON events, validates them, pushes them into a bounded internal queue, and returns `202 Accepted` in <1ms. A background flusher batches events (e.g., up to 100 events or every 100ms) to a slower `Sink` interface. When the queue is full under burst load, immediately shed load with `503 Service Unavailable` and `Retry-After: 1` instead of blocking HTTP goroutines or OOMing.
- **Key Constraints & Acceptance Criteria:**
  - Support `Shutdown(ctx)` that stops accepting new HTTP requests, flushes all already-accepted (`202`) events in the queue to the sink, and exits cleanly.
  - Track atomic counters for `accepted`, `shed`, `flushed`, and `sink_errors`.
  - Write a load test with a deliberately slow `Sink` proving that `POST /v1/events` stays fast, sheds excess traffic with `503`, and loses zero `202`-acknowledged events on graceful shutdown.

---

### 19. Circuit-Breaker `http.RoundTripper` for Upstream Calls
- **Level:** Intermediate
- **Target Concept:** Three-state circuit breaker (`Closed` → `Open` → `Half-Open`) guarding outbound HTTP dependencies
- **Sub-class from TOC:** Microservice fault isolation & tail-latency protection
- **Problem Statement:**
  Implement a thread-safe `CircuitBreakerTransport` implementing `http.RoundTripper`. Track consecutive upstream failures (network errors or `5xx` responses—**not** `4xx` client errors):
  - **Closed:** Requests pass through; after `N` consecutive failures, trip to **Open**.
  - **Open:** Immediately return `ErrCircuitOpen` without making any network call until `cooldown` elapses.
  - **Half-Open:** Allow a limited probe (e.g., 1 request) through; if it succeeds, reset to **Closed**, otherwise trip back to **Open**.
- **Key Constraints & Acceptance Criteria:**
  - Guard against thundering herds in `Half-Open`: allow at most `maxHalfOpenProbes` concurrent probes while failing other concurrent callers fast.
  - Use an injectable clock for deterministic state-transition tests (`Closed -> Open -> Half-Open -> Closed` and `Half-Open -> Open`).
  - Confirm with an `httptest.Server` call counter that zero HTTP requests reach the upstream server while the breaker is `Open`.

---

### 20. Production Observability: `log/slog`, Metrics & Isolated `pprof`
- **Level:** Intermediate
- **Target Concept:** Structured request logging (`log/slog`), HTTP metrics instrumentation, and exposing `net/http/pprof` safely on an internal-only mux
- **Sub-class from TOC:** High-throughput service diagnostics & production readiness
- **Problem Statement:**
  Instrument a multi-endpoint HTTP service with:
  1. **Structured logging (`log/slog`):** Attach a request-scoped logger (with `request_id`, `method`, `path`) to `r.Context()` and emit a single canonical JSON log line per request containing status, latency_ms, and bytes written.
  2. **Endpoint metrics:** Record request count and latency histogram/buckets partitioned by `(route_pattern, status_class)` (using Go 1.22+ `r.Pattern` to avoid high-cardinality URL path explosions!) exposed at `GET /metrics`.
  3. **Isolated Admin Mux:** Serve `net/http/pprof` handlers and `/healthz` / `/readyz` on a **separate** `http.ServeMux` bound to `127.0.0.1` so profiling endpoints are never accidentally exposed on the public API port.
- **Key Constraints & Acceptance Criteria:**
  - Do **not** register `pprof` onto `http.DefaultServeMux` via blank import `_ "net/http/pprof"` on the public server; explicitly wire `pprof.Index`, `pprof.Cmdline`, `pprof.Profile`, `pprof.Symbol`, and `pprof.Trace` onto the private admin mux.
  - Use route templates (`r.Pattern`, e.g., `/users/{id}`) rather than raw `r.URL.Path` (e.g., `/users/99182`) as metric labels.
  - Test that the public port returns `404` for `/debug/pprof/`, while the admin mux serves `/debug/pprof/`, `/metrics`, and `/readyz` (`200` / `503` toggleable).

---

## Suggested Practice Workflow

For each problem:
1. **Scaffold:** Create a standalone module or package (e.g., `01-book-catalog/`) with `go.mod` and `_test.go` files.
2. **Design the Wire Contract First:** Write down request/response structs, status codes, timeouts, and error formats before writing handler code.
3. **Verify Rigorously:**
   ```bash
   go test -v -race -count=3 ./...
   ```
4. **Profile & Benchmark (especially #5, #6, #10, #18):**
   ```bash
   go test -bench=. -benchmem ./...
   ```
