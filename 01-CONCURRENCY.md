# 01 — Concurrency and Parallel Coordination Practice Problems

A curated set of **20 day-sized practice problems** for basic-to-intermediate Go programmers, mapped directly to **Section 1: Concurrency and Parallel Coordination Problems** in [TOC.md](./TOC.md).

Each problem is designed to:
- Be **solvable in a single day** (~2–6 hours including tests).
- Target **one specific concurrency concept** or primitive.
- Build practical muscle memory with Go's CSP model, `sync` primitives, `context`, `errgroup`, and the built-in race detector (`go test -race`).

> [!TIP]
> **Golden Rule for Every Problem:** Always run your test suite with `go test -race ./...` and verify there are no data races or leaked goroutines.

---

## Progression Overview

| Tier | Focus Area | Problems | Level |
|---|---|---|---|
| **Tier 1** | Goroutines, `sync` Primitives & Memory Safety | #1 – #5 | Basic |
| **Tier 2** | Channels, `select` & Non-Blocking Patterns | #6 – #10 | Basic → Intermediate |
| **Tier 3** | Pipelines, Fan-Out / Fan-In & Worker Pools | #11 – #14 | Intermediate |
| **Tier 4** | Context, Structured Concurrency & Coordination | #15 – #20 | Intermediate |

---

## Tier 1: Goroutines, `sync` Primitives & Memory Safety

### 1. Concurrent TCP Port Scanner
- **Level:** Basic
- **Target Concept:** Goroutine spawning and `sync.WaitGroup` lifecycle synchronization
- **Sub-class from TOC:** Massive I/O-bound fan-out / fan-in
- **Problem Statement:**
  Build a CLI/package function `ScanPorts(host string, startPort, endPort int, timeout time.Duration) []int` that checks which TCP ports in a range (e.g., `1–1024`) are open on a local test server or target host. Spin up goroutines to probe ports concurrently instead of sequentially, wait for all probes to finish without `time.Sleep`, and return the sorted list of open ports.
- **Key Constraints & Acceptance Criteria:**
  - Use `sync.WaitGroup` (`wg.Add`, `defer wg.Done()`, `wg.Wait()`) rather than arbitrary sleeps.
  - Capture loop variables safely and protect the shared `openPorts` slice (or collect via a channel).
  - Write a test spinning up 3–5 ephemeral `net.Listen("tcp", "127.0.0.1:0")` servers and verify all listening ports are detected far faster than sequential scanning.

---

### 2. Thread-Safe URL Hit Counter & Race Fixer
- **Level:** Basic
- **Target Concept:** Mutual exclusion with `sync.Mutex` and diagnosing data races using `-race`
- **Sub-class from TOC:** Shared-state coordination
- **Problem Statement:**
  Implement an in-memory `HitTracker` with methods `Record(path string, latency time.Duration)` and `Stats(path string) (count int, avgLatency time.Duration)`. First write a test that spawns 50 goroutines calling `Record` and `Stats` concurrently to deliberately expose a map concurrent read/write panic or race under `go test -race`, then make `HitTracker` completely race-free using `sync.Mutex`.
- **Key Constraints & Acceptance Criteria:**
  - Keep critical sections minimal (compute or copy values before returning; never expose internal mutable map references).
  - Return a value snapshot from `Stats` so callers cannot mutate internal state.
  - Pass `go test -race -count=10 ./...`.

---

### 3. Read-Heavy Feature Flag Cache
- **Level:** Basic
- **Target Concept:** Reader/writer locking with `sync.RWMutex`
- **Sub-class from TOC:** Shared-state coordination under asymmetric read/write load
- **Problem Statement:**
  Build a `FlagStore` holding boolean feature flags (`IsEnabled(key string) bool`, `Set(key string, val bool)`, `Snapshot() map[string]bool`). Optimize it for workloads that are 95% reads and 5% writes using `sync.RWMutex` so concurrent readers do not block each other.
- **Key Constraints & Acceptance Criteria:**
  - Use `RLock`/`RUnlock` on read paths and `Lock`/`Unlock` on write paths.
  - Ensure `Snapshot()` returns a defensive copy of the underlying map.
  - Write a Go benchmark (`BenchmarkFlagStoreMutex` vs `BenchmarkFlagStoreRWMutex` using `b.RunParallel`) comparing throughput under a 95:5 read/write ratio.

---

### 4. Lock-Free Request ID Generator & Maintenance Switch
- **Level:** Basic
- **Target Concept:** Lock-free atomic operations (`sync/atomic`: `atomic.Uint64`, `atomic.Bool`, Compare-And-Swap)
- **Sub-class from TOC:** High-throughput lock-free coordination
- **Problem Statement:**
  Implement a `Gatekeeper` struct used in an HTTP middleware simulation that:
  1. Issues strictly unique, monotonically increasing request IDs (`NextID() uint64`).
  2. Tracks current in-flight requests (`Enter()`, `Exit()`, `InFlight() int64`).
  3. Supports a one-time atomic state transition `TripMaintenance() bool` that returns `true` only for the *first* goroutine that flips the flag from `false` to `true` (using `CompareAndSwap`).
- **Key Constraints & Acceptance Criteria:**
  - Zero mutexes and zero channels—use only `sync/atomic` types (`atomic.Uint64`, `atomic.Int64`, `atomic.Bool`).
  - Write a concurrency test with 200 goroutines asserting zero duplicate IDs, final `InFlight() == 0`, and that `TripMaintenance()` returns `true` for **exactly one** caller.

---

### 5. Idempotent Lazy Config Loader
- **Level:** Basic
- **Target Concept:** One-time concurrent initialization with `sync.Once` (and `sync.OnceValue` / `sync.OnceValues`)
- **Sub-class from TOC:** Safe lazy initialization under contention
- **Problem Statement:**
  Build a `SecretLoader` whose `Get() (Config, error)` method simulates an expensive operation (e.g., reading and parsing a JSON file with a 100ms delay) the first time it is called, while returning the cached result immediately on all subsequent calls—even when 100 goroutines call `Get()` simultaneously at startup.
- **Key Constraints & Acceptance Criteria:**
  - Guarantee the underlying loader function executes **at most once** (verified with an `atomic.Int32` call counter in tests).
  - Bonus: Compare classic `sync.Once` + struct fields against Go 1.21+ `sync.OnceValues`.
  - Ensure all waiting callers block until initialization finishes rather than reading a zero-value `Config`.

---

## Tier 2: Channels, `select` & Non-Blocking Patterns

### 6. Deterministic Ring Token Passer
- **Level:** Basic
- **Target Concept:** Unbuffered channels as synchronous hand-off / rendezvous barriers
- **Sub-class from TOC:** Goroutine synchronization via CSP message passing
- **Problem Statement:**
  Create `N` worker goroutines arranged in a logical ring (`0 -> 1 -> ... -> N-1 -> 0`). Pass a `Token{Round int, Log []int}` from worker `0` around the ring for `R` full rounds. Each worker appends its ID to `Log`, passes the token to the next worker via an unbuffered channel, and exits cleanly once `R` rounds complete.
- **Key Constraints & Acceptance Criteria:**
  - Use unbuffered `chan Token` between adjacent workers (no mutexes, no `WaitGroup` for ordering).
  - Verify the resulting `Token.Log` matches `[0, 1, ..., N-1, 0, 1, ...]` deterministically across runs.
  - Ensure all `N` goroutines exit with no deadlock or leaked goroutine on completion.

---

### 7. Hybrid Size-or-Time Log Batcher
- **Level:** Basic → Intermediate
- **Target Concept:** Multiplexing channels and timers with `select` + `time.NewTicker`
- **Sub-class from TOC:** Buffered streaming and periodic flushing
- **Problem Statement:**
  Implement an async `LogBatcher` with `Log(entry string)` and `Close()`. A background goroutine reads from a buffered channel and invokes a `flushFn(batch []string)` callback whenever **either**:
  - `maxBatchSize` entries have accumulated (e.g., 10), **or**
  - `flushInterval` has elapsed since the last flush (e.g., 200ms).
- **Key Constraints & Acceptance Criteria:**
  - Reset or respect the ticker cleanly so empty batches are never flushed.
  - When `Close()` is called, stop accepting new logs, drain any remaining entries in the buffer, flush the final partial batch, and block until the background goroutine finishes.
  - Stop the `time.Ticker` on exit (`defer ticker.Stop()`).

---

### 8. Load-Shedding Telemetry Emitter
- **Level:** Basic → Intermediate
- **Target Concept:** Non-blocking channel sends and receives using `select` with `default`
- **Sub-class from TOC:** Backpressure & non-blocking event handling
- **Problem Statement:**
  Build a `MetricsEmitter` backed by a fixed-capacity channel (e.g., capacity 16) and a slow consumer. Producers call `Emit(event Event) bool`: if the channel has room, enqueue and return `true`; if the channel is full, **never block the caller**—immediately drop the event, increment an atomic `Dropped()` counter, and return `false`.
- **Key Constraints & Acceptance Criteria:**
  - Use `select { case ch <- e: ... default: ... }`.
  - Demonstrate in tests that `Emit` returns in microseconds even when the consumer is paused/slow, and that `Accepted() + Dropped() == TotalSent`.

---

### 9. Hedged Mirror Query (First Healthy Response Wins)
- **Level:** Intermediate
- **Target Concept:** Racing multiple concurrent operations with `select` and timeout fallback
- **Sub-class from TOC:** Massive I/O-bound fan-out / fan-in
- **Problem Statement:**
  Write `FetchFastest(ctx context.Context, mirrors []string) (Result, error)` that queries 3–5 replica endpoints concurrently, ignores failed responses unless *all* mirrors fail, and returns the **first successful** response—or returns a timeout error if none succeed before `ctx` expires.
- **Key Constraints & Acceptance Criteria:**
  - Size the internal result channel appropriately (buffered with `len(mirrors)`) so slower/losing goroutines **never block forever** when trying to send after the winner has already returned.
  - Handle the "all mirrors returned errors" case without hanging.
  - Verify via `runtime.NumGoroutine()` that losing mirror goroutines exit cleanly.

---

### 10. Token-Bucket Rate Limiter
- **Level:** Intermediate
- **Target Concept:** Time-based pacing with channels (`time.NewTicker` + buffered token channel)
- **Sub-class from TOC:** Bounded parallelism & rate control
- **Problem Statement:**
  Implement a `RateLimiter` from scratch (without `golang.org/x/time/rate`) configured with `ratePerSec int` and `burst int`. Callers invoke `Wait(ctx context.Context) error` before performing work: it returns `nil` immediately if a burst token is available, waits for the next replenished token if empty, or returns `ctx.Err()` if cancelled while waiting.
- **Key Constraints & Acceptance Criteria:**
  - Pre-fill the buffered token channel up to `burst` on startup, and replenish tokens at `1s / ratePerSec` without exceeding `burst` (non-blocking refill send).
  - Support `Stop()` to shut down the refiller goroutine and ticker cleanly.
  - Test both burst behavior (first `burst` calls finish instantly) and steady-state throttling over a 500ms window.

---

## Tier 3: Pipelines, Fan-Out / Fan-In & Worker Pools

### 11. Four-Stage Streaming Log Pipeline
- **Level:** Intermediate
- **Target Concept:** Channel pipelines, directional channels (`<-chan` / `chan<-`), and strict channel-closing ownership
- **Sub-class from TOC:** Pipeline architectures
- **Problem Statement:**
  Build a composable 4-stage pipeline that processes raw log lines:
  1. `Generate(ctx, lines []string) <-chan string`
  2. `Parse(ctx, in <-chan string) <-chan LogRecord` (skips malformed lines)
  3. `FilterErrors(ctx, in <-chan LogRecord) <-chan LogRecord` (keeps only `ERROR`/`WARN`)
  4. `Summarize(ctx, in <-chan LogRecord) map[string]int` (counts errors by service)
- **Key Constraints & Acceptance Criteria:**
  - Only the **producer** of each channel closes it (`defer close(out)`).
  - Every stage must select on `ctx.Done()` during both reads and sends so cancelling downstream (e.g., taking only the first 5 errors) immediately unblocks and terminates all upstream stages without leaking goroutines.

---

### 12. Parallel Directory Word-Frequency Analyzer
- **Level:** Intermediate
- **Target Concept:** Fan-out across workers and fan-in channel merging (`merge` pattern)
- **Sub-class from TOC:** Massive I/O-bound fan-out / fan-in
- **Problem Statement:**
  Given a directory containing dozens of `.txt` or `.md` files, walk the tree to emit file paths on a channel, fan out file-reading and word-counting across `N` worker goroutines (each outputting a `chan map[string]int`), implement a generic `Merge[T any](ctx context.Context, chans ...<-chan T) <-chan T` helper to fan results back into a single stream, and aggregate the top-10 most frequent words.
- **Key Constraints & Acceptance Criteria:**
  - Implement `Merge` cleanly using one forwarding goroutine per input channel and a `sync.WaitGroup` closing the merged output channel once all inputs close.
  - Avoid shared mutable maps across workers—each worker produces its own local map and passes ownership over the channel.

---

### 13. Bounded Worker Pool with Graceful Drain
- **Level:** Intermediate
- **Target Concept:** Fixed worker pool, job queues, backpressure, and graceful shutdown
- **Sub-class from TOC:** Worker pools and bounded parallelism
- **Problem Statement:**
  Build a reusable `Pool[T any, R any]` with `NewPool(workers, queueSize int, fn func(context.Context, T) (R, error))`, `Submit(ctx context.Context, job T) error`, `Results() <-chan Result[R]`, and `Shutdown(ctx context.Context) error`.
- **Key Constraints & Acceptance Criteria:**
  - Enforce bounded concurrency (never more than `workers` jobs running simultaneously—verify this in a test using an atomic active-worker counter).
  - Reject new `Submit` calls once `Shutdown` begins (`ErrPoolClosed`).
  - `Shutdown(ctx)` closes the job queue, waits for queued/in-flight jobs to drain, closes `Results()`, and cancels worker contexts if `ctx` deadline expires first.

---

### 14. Semaphore-Bounded Concurrent URL Fetcher
- **Level:** Intermediate
- **Target Concept:** Counting semaphore (`chan struct{}` or `golang.org/x/sync/semaphore`) for dynamic bounded concurrency
- **Sub-class from TOC:** Worker pools and bounded parallelism
- **Problem Statement:**
  Write `FetchAll(ctx context.Context, urls []string, maxConcurrent int) []FetchOutcome` that processes an arbitrary slice of URLs while guaranteeing at most `maxConcurrent` HTTP requests are in flight at any instant, and returns results **in the exact same index order** as the input `urls` slice.
- **Key Constraints & Acceptance Criteria:**
  - Acquire a semaphore slot before starting each HTTP call and `defer` its release (respecting `ctx.Done()` while waiting for a slot).
  - Store each outcome at `outcomes[i]` directly—no mutex needed if each goroutine writes only to its own unique index `i` before `wg.Wait()`.
  - Test against a local `httptest.Server` that tracks max simultaneous connections and asserts `maxObserved <= maxConcurrent`.

---

## Tier 4: Context, Structured Concurrency & Coordination

### 15. Cascading RPC Tree & Zero-Leak Verifier
- **Level:** Intermediate
- **Target Concept:** `context.Context` cancellation/deadline propagation (`WithTimeout`, `WithCancelCause`) and goroutine leak testing
- **Sub-class from TOC:** Cancellation and timeout propagation
- **Problem Statement:**
  Simulate a 3-tier request call tree (`Gateway -> AuthService & ProfileService -> Cache & Database`). When the top-level request context times out after 50ms—or `ProfileService` cancels early—every nested goroutine in the call tree must observe `ctx.Done()`, abort simulated work, and clean up.
- **Key Constraints & Acceptance Criteria:**
  - Propagate `context.Context` as the first parameter of every function; attach diagnostic reasons using `context.WithCancelCause` / `context.Cause`.
  - Write a test helper that records `runtime.NumGoroutine()` before and shortly after the cancelled call completes, failing if any goroutine remains leaked.

---

### 16. Fail-Fast Microservice Page Assembler
- **Level:** Intermediate
- **Target Concept:** Structured concurrency and fail-fast error propagation with `golang.org/x/sync/errgroup`
- **Sub-class from TOC:** Massive I/O-bound fan-out / fan-in
- **Problem Statement:**
  Build a `LoadDashboard(ctx context.Context, userID string) (Dashboard, error)` function that concurrently fetches:
  1. User Profile (50ms)
  2. Recent Orders (80ms)
  3. Recommended Items (120ms)
  4. Account Notifications (60ms)
  Using `errgroup.WithContext`, if any dependency returns an error, immediately cancel the sibling requests and return the first error. Also implement a variant capping concurrency with `g.SetLimit(2)`.
- **Key Constraints & Acceptance Criteria:**
  - Use `errgroup.WithContext` and assign each response to its own struct field (no mutex needed).
  - Test the failure path: make `User Profile` fail at 20ms and assert `LoadDashboard` returns in ~20ms (not 120ms) and that the slower siblings received `ctx.Done()`.

---

### 17. Cache Stampede Preventer (Singleflight from Scratch)
- **Level:** Intermediate
- **Target Concept:** Request coalescing / in-flight deduplication (mutex + per-key `sync.WaitGroup` / broadcast)
- **Sub-class from TOC:** Parallel coordination & contention elimination
- **Problem Statement:**
  Implement a generic `Group[V any]` with `Do(key string, fn func() (V, error)) (val V, shared bool, err error)` from scratch (without importing `golang.org/x/sync/singleflight`). When 50 goroutines simultaneously request `"user:42"` during a cache miss, `fn` must execute **only once**, and all 50 callers receive the exact same `val`, `err`, and `shared == true` (for coalesced callers).
- **Key Constraints & Acceptance Criteria:**
  - Only lock the map of in-flight calls while checking/inserting/deleting the entry—**never hold the mutex while executing `fn()`**, otherwise unrelated keys are blocked.
  - Handle panics or errors cleanly and remove the key from the active map once `fn()` finishes so future calls execute fresh.
  - Verify with tests: 50 concurrent calls for `"keyA"` invoke `fn` once, while concurrent `"keyA"` and `"keyB"` execute in parallel.

---

### 18. In-Memory Pub/Sub Topic Broker with Slow-Consumer Isolation
- **Level:** Intermediate
- **Target Concept:** Event-driven fan-out multiplexer & dynamic subscriber lifecycle management
- **Sub-class from TOC:** Event-driven multiplexers and brokers
- **Problem Statement:**
  Implement an in-memory `Broker` with `Subscribe(topic string, bufSize int) (<-chan Message, func())` (returning a channel and an `unsubscribe` function), `Publish(topic string, payload any)`, and `Close()`. Multiple publishers and subscribers operate concurrently across topics.
- **Key Constraints & Acceptance Criteria:**
  - A slow or stalled subscriber whose buffer is full must **not** block `Publish()` or starve healthy subscribers (use non-blocking send with drop-count or policy).
  - Avoid closing a subscriber channel from `Publish` while `Unsubscribe` or another sender could also close/send on it (prevent "send on closed channel" panics cleanly).
  - Test dynamic subscribe/unsubscribe under concurrent publishing with `-race`.

---

### 19. Graceful HTTP Server & Background Worker Coordinator
- **Level:** Intermediate
- **Target Concept:** OS signal handling (`signal.NotifyContext`) + multi-component graceful shutdown orchestration
- **Sub-class from TOC:** Cancellation and timeout propagation
- **Problem Statement:**
  Build a small service running two concurrent components:
  1. A `net/http` server with a `/work` endpoint that takes 300ms to finish.
  2. A background worker loop ticking every 200ms to process a queue.
  Wire `signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)` (and test via an injectable shutdown `context`) so that on shutdown signal: new HTTP connections stop, in-flight `/work` requests finish within a 2s grace period, the background worker completes its current tick and exits, and `main` returns cleanly.
- **Key Constraints & Acceptance Criteria:**
  - Coordinate startup errors (e.g., port already in use) and shutdown completion using `errgroup` or explicit error channels.
  - Write an integration test sending an in-flight `/work` request, triggering shutdown cancellation immediately, and verifying the request still receives `200 OK` while subsequent requests fail and all goroutines exit.

---

### 20. Bounded Blocking Ring Buffer with `sync.Cond`
- **Level:** Intermediate
- **Target Concept:** Condition-variable signaling (`sync.Cond`: `Wait`, `Signal`, `Broadcast`) and predicate loops
- **Sub-class from TOC:** Producer-consumer coordination without channels
- **Problem Statement:**
  Implement a fixed-capacity `BlockingQueue[T any]` backed by a circular slice buffer and coordinated with `sync.Mutex` + `sync.Cond` (not channels). Provide `Push(item T) bool`, `Pop() (T, bool)`, and `Close()`:
  - `Push` blocks while the queue is full (unless closed, returning `false`).
  - `Pop` blocks while the queue is empty (returning `(zero, false)` once closed and drained).
- **Key Constraints & Acceptance Criteria:**
  - Always guard `cond.Wait()` inside a `for` loop re-checking the condition (not an `if` statement) to handle wakeups safely.
  - Use `Broadcast()` inside `Close()` so *all* blocked producers and consumers wake up and exit instead of hanging forever.
  - Test with multiple concurrent producers and consumers pushing/popping 10,000 items, verifying exact item preservation and clean termination on `Close()`.

---

## Suggested Practice Workflow

For each problem:
1. **Scaffold:** Create a package/folder (e.g., `01-port-scanner/`) with `go.mod` and a `_test.go` file.
2. **Design First:** Identify who owns each channel, which lock protects which fields, and how every goroutine exits.
3. **Verify Rigorously:**
   ```bash
   go test -v -race -count=5 ./...
   ```
4. **Benchmark (where relevant):** Compare sequential vs. concurrent or `Mutex` vs. `RWMutex` using `go test -bench=. -benchmem`.
