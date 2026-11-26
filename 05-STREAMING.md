# 05 — Data Pipelines, Streaming, and ETL Practice Problems

A curated set of **20 day-sized practice problems** for basic-to-intermediate Go programmers, mapped directly to **Section 5: Data Pipelines, Streaming, and ETL** in [TOC.md](./TOC.md).

Each problem is designed to:
- Be **solvable in a single day** (~2–6 hours including tests).
- Target **one specific streaming, parsing, backpressure, state-management, or ETL concept**.
- Build practical engineering fluency with Go's streaming primitives (`io.Reader`, `io.Writer`, `io.Pipe`, `bufio`, `encoding/csv`, `encoding/json`, `compress/gzip`, `container/heap`, `sync.Pool`, `context`, `testing.B`) and real-world data pipeline patterns.

> [!TIP]
> **Golden Rule for Every Problem:** Treat `io.Reader`, `io.Writer`, `context.Context`, and clocks (`func() time.Time` or a tiny interface) as injected dependencies. Keep your pipeline stages decoupled from disk paths, network brokers, and wall-clock sleeps so every stage, backpressure path, batch flush, and retry policy can be tested deterministically in milliseconds—and always run `go test -race ./...`!

---

## Progression Overview

| Tier | Focus Area | Problems | Level |
|---|---|---|---|
| **Tier 1** | Streaming I/O, Parsers & Memory-Bounded ETL Foundations | #1 – #5 | Basic |
| **Tier 2** | Multi-Stage Pipelines, Backpressure, Batching & Sinks | #6 – #10 | Basic → Intermediate |
| **Tier 3** | Stream Consumers, Checkpointing & Stateful Processing | #11 – #15 | Intermediate |
| **Tier 4** | Rule Engines, Telemetry Ingestion & High-Throughput Tuning | #16 – #20 | Intermediate |

---

## Tier 1: Streaming I/O, Parsers & Memory-Bounded ETL Foundations

### 1. Composable `io.Reader` / `io.Writer` Compression & Checksum Pipeline
- **Level:** Basic
- **Target Concept:** `io.Reader` / `io.Writer` composability, `io.TeeReader` / `io.MultiWriter`, and `io.Pipe` for constant-memory (`O(1)` heap) stream processing
- **Sub-class from TOC:** High-speed streaming I/O (`io.Reader` / `io.Writer` composability)
- **Problem Statement:**
  Build a streaming file/stream packager `streamcopy` that reads an arbitrarily large input stream (or `.gz` input), normalizes line endings (`\r\n` → `\n`) on the fly via a custom `io.Reader` wrapper, computes a SHA-256 digest and exact uncompressed byte count in a single pass, and writes a gzip-compressed output stream without buffering the payload in memory.
- **Key Constraints & Acceptance Criteria:**
  - Never call `io.ReadAll` or buffer whole files in RAM—memory usage must remain flat even when streaming a 500 MB synthetic reader (`io.LimitReader`).
  - Handle arbitrary caller buffer sizes in your custom `Read(p []byte)` implementation (including `len(p) == 1` and `\r` split across two consecutive `Read` calls!).
  - Write unit tests with `testing/iotest` (`OneByteReader`, `HalfReader`, `DataErrReader`) to prove your `io.Reader` handles partial reads and EOF-with-data cleanly.

---

### 2. Streaming CSV-to-NDJSON Converter with Type Coercion & Bad-Row Split
- **Level:** Basic
- **Target Concept:** Row-by-row `encoding/csv.Reader` streaming, schema-driven type coercion, and clean-vs-error output routing
- **Sub-class from TOC:** Batch ETL jobs that parse CSV/JSON/Parquet and load into warehouses
- **Problem Statement:**
  Implement a streaming ETL transformer `csv2ndjson` that reads a headered CSV stream (`id,email,amount_cents,signup_at,active`) and emits newline-delimited JSON (NDJSON) records to an output writer while routing any malformed rows (wrong column count, non-integer `amount_cents`, invalid RFC3339 timestamp, empty email) to a separate `badRows io.Writer` (original row + `line_number` + `error_reason`).
- **Key Constraints & Acceptance Criteria:**
  - Set `csvReader.ReuseRecord = true` (safely copying values before retaining anything) and verify header order dynamically rather than hardcoding column indices.
  - Strip UTF-8 BOM (`\xEF\xBB\xBF`) if present on the first header cell, and emit deterministic JSON fields with an explicit `line_number` metadata field when requested.
  - Write table-driven tests covering: reordered CSV columns, quoted fields containing embedded commas/newlines, BOM headers, and mixed valid/invalid rows ensuring zero silent drops.

---

### 3. Memory-Bounded Token-by-Token JSON Array Streamer
- **Level:** Basic
- **Target Concept:** Incremental JSON parsing with `json.Decoder` (`Token()`, `More()`, `Decode()`) to process massive JSON payloads without DOM materialization
- **Sub-class from TOC:** Batch ETL jobs that parse CSV/JSON/Parquet and load into warehouses
- **Problem Statement:**
  Write a streaming JSON aggregator that reads a single giant JSON document containing a top-level array (or nested `"events": [...]` field) of millions of event objects, filters and aggregates counts/sums per `tenant_id` in one pass, and outputs a summary report—all without loading the JSON array into a Go slice.
- **Key Constraints & Acceptance Criteria:**
  - Use `dec.Token()` to walk past outer object keys until reaching the target `[` delimiter, then loop with `for dec.More()` calling `dec.Decode(&event)` one item at a time and closing with the matching `]` token.
  - Use `dec.UseNumber()` (or integer cents) to avoid float64 precision loss on IDs or monetary fields.
  - Write tests verifying: handling of empty arrays `[]`, nested objects before the target array, malformed element errors mid-stream, and a benchmark comparing memory allocation (`b.ReportAllocs`) against `json.Unmarshal`.

---

### 4. Stateful Multi-Line Log Frame Scanner (`bufio.SplitFunc`)
- **Level:** Basic
- **Target Concept:** Custom `bufio.SplitFunc` frame boundaries, multi-line record assembly (e.g., Java/Go stack traces), and explicit buffer-cap error handling
- **Sub-class from TOC:** Log and telemetry ingestion pipelines
- **Problem Statement:**
  Application logs frequently mix single-line timestamps (`2026-11-26T10:00:00Z ERROR ...`) with indented continuation lines (stack traces). Build a custom `bufio.Scanner` splitter (`SplitLogRecord`) that emits one complete logical log event per `Scan()` call by grouping any indented or non-timestamped continuation lines with the preceding header line.
- **Key Constraints & Acceptance Criteria:**
  - Respect `atEOF`: do **not** emit a buffered record until the *next* header line arrives (or `atEOF == true`), and handle continuation lines arriving across arbitrary `Read()` chunk boundaries.
  - Guard against unbounded stack traces by enforcing a `maxRecordBytes` limit, returning an explicit error instead of exhausting memory.
  - Write tests feeding inputs chunked at awkward byte offsets (splitting mid-timestamp, mid-CRLF, and mid-stacktrace) via `iotest.OneByteReader` plus empty-input and oversized-record edge cases.

---

### 5. Declarative Record Validator & Deterministic PII Redactor
- **Level:** Basic
- **Target Concept:** Composable `Transform` stage pattern, declarative field validation rules, and keyed HMAC-SHA256 pseudonymization
- **Sub-class from TOC:** Log and telemetry ingestion pipelines
- **Problem Statement:**
  Build a reusable ETL transformation stage `sanitize` for `map[string]any` (or typed event structs) that evaluates a declarative rule config:
  - **Validate:** required fields, allowed enum values, numeric min/max bounds, and regex format checks.
  - **Redact / Pseudonymize:** drop sensitive keys (`ssn`, `password`), mask partial fields (`4111-****-****-1111`), or deterministically hash identifiers (`email`, `ip`) using `crypto/hmac` + SHA-256 with a configurable salt so downstream joins still work without exposing raw PII.
- **Key Constraints & Acceptance Criteria:**
  - Never mutate the caller's input map/struct in place if shared downstream; return a clean copy or document ownership explicitly.
  - Collect **all** field validation failures on a record (not just the first error) into a structured `ValidationError` slice so bad records are debuggable in one pass.
  - Write tests verifying deterministic HMAC output for identical inputs under the same key, distinct hashes under rotated keys, and multi-error reporting.

---

## Tier 2: Multi-Stage Pipelines, Backpressure, Batching & Sinks

### 6. Backpressured Multi-Stage Concurrent Pipeline with Early Cancellation
- **Level:** Basic → Intermediate
- **Target Concept:** Bounded channel stages (`Extract -> Parse -> Enrich -> Sink`), backpressure propagation, and leak-free goroutine shutdown with `errgroup` / `context`
- **Sub-class from TOC:** Easy multi-stage concurrent pipelines with bounded memory and backpressure
- **Problem Statement:**
  Build a 4-stage concurrent pipeline framework processing records from an `Extract` producer through parallel `Transform` workers (`N` workers) and an ordered or unordered `Sink`. When the `Sink` slows down, upstream stages must naturally block (bounded channel capacity) rather than buffering infinitely; when `Sink` returns a fatal error or `ctx` is canceled, **every** goroutine in all stages must exit cleanly without blocking on a full channel.
- **Key Constraints & Acceptance Criteria:**
  - Never send on or receive from a pipeline channel without a `select { case ...: case <-ctx.Done(): return }` guard once cancellation is possible.
  - Prove zero goroutine leaks in tests (`runtime.NumGoroutine()` check or `goleak`) when: (a) producer errors mid-stream, (b) worker #2 errors while sink is blocked, and (c) external `ctx` cancels after 10 items.
  - Write a test with a deliberately slow sink asserting that total in-flight items never exceed `sum(channelCapacities) + workerCount`.

---

### 7. Dual-Trigger Batcher (`maxSize` OR `maxWait`) with Clean Tail Flush
- **Level:** Basic → Intermediate
- **Target Concept:** Time-and-count dual-trigger batching (`select` + `time.Timer`), timer reset hygiene, and graceful drain on EOF/shutdown
- **Sub-class from TOC:** Log and telemetry ingestion pipelines / Stream consumers
- **Problem Statement:**
  Downstream warehouses and HTTP bulk APIs hate 1-row writes but users hate stale data during low traffic. Implement a generic `Batcher[T any]` stage that reads items from an input channel and emits `[]T` batches whenever **either** `len(batch) == maxSize` **or** `maxWait` elapses since the first item in the current batch arrived.
- **Key Constraints & Acceptance Criteria:**
  - Do **not** fire empty batches when the stream is idle, and reset the timer cleanly after a size-triggered flush so the next batch gets its full `maxWait` window.
  - On input channel close (or graceful drain), immediately flush any remaining partial `batch` before closing the output channel; never silently drop the tail!
  - Inject a fake clock/ticker or controllable trigger in tests so batch-timeout tests run deterministically in `<10ms` without flaky `time.Sleep` timing.

---

### 8. Idempotent Batch Warehouse Loader with Exponential Backoff & DLQ
- **Level:** Basic → Intermediate
- **Target Concept:** `database/sql` transactional batch `INSERT ... ON CONFLICT DO UPDATE`, transient vs. permanent error classification, and jittered backoff
- **Sub-class from TOC:** Batch ETL jobs that parse CSV/JSON/Parquet and load into warehouses
- **Problem Statement:**
  Build a `WarehouseLoader` that writes batches of normalized order/metric records into SQLite (via `database/sql` + a pure-Go driver like `modernc.org/sqlite` or a mock `BatchStore` interface) using idempotent upserts. Classify failures into **transient** (connection reset, SQLITE_BUSY/timeout → retry with capped exponential backoff + full jitter) vs. **permanent** (constraint/type error → route offending batch/record to a DLQ without retrying).
- **Key Constraints & Acceptance Criteria:**
  - Wrap each batch write in a `sql.Tx` (`BeginTx` + `defer tx.Rollback()` + `Commit`) and chunk oversized batches safely below SQL bind-parameter limits (e.g., max 500 rows per statement).
  - Re-running the loader with overlapping or duplicate records must produce identical final table state (idempotency).
  - Write tests injecting transient failures (succeeds on attempt #3), permanent failures (immediate DLQ route, 1 attempt), context cancellation during backoff sleep, and duplicate batch replay.

---

### 9. Time- & Size-Partitioned Compressed Sink Writer
- **Level:** Intermediate
- **Target Concept:** Dynamic partition routing (`dt=YYYY-MM-DD/event_type=...`), bounded LRU open-file cache, and atomic temp-to-final gzip file rotation
- **Sub-class from TOC:** Batch ETL jobs / Log and telemetry ingestion pipelines
- **Problem Statement:**
  Build a data-lake sink `PartitionSink` that accepts timestamped events and writes gzip-compressed NDJSON part files organized by partition key (e.g., `<base>/dt=2026-11-26/type=click/part-0001.ndjson.gz`). Rotate to a new part file whenever the current writer exceeds `maxBytes` (uncompressed or compressed) or `maxRecords`, and cap the number of concurrently open file descriptors using an LRU eviction policy.
- **Key Constraints & Acceptance Criteria:**
  - Write active parts to hidden staging names (e.g., `.part-0001.ndjson.gz.tmp`), `Close()` the `gzip.Writer` (flushing footer!), `Sync()` and close the `os.File`, and atomically `os.Rename` to the final name on rotation or sink `Close()`.
  - Evict and finalize the least-recently-used partition writer cleanly when `maxOpenFiles` is exceeded, reopening a fresh `part-NNNN` sequence if new events for that partition arrive later.
  - Write tests verifying: `maxOpenFiles = 2` across 5 interleaved partitions never leaks FDs, every committed `.gz` file decompresses cleanly with `gzip.NewReader`, and zero `.tmp` files remain after `Close()`.

---

### 10. Stream Enrichment Stage with TTL Cache & `singleflight`
- **Level:** Intermediate
- **Target Concept:** High-throughput stream-table enrichment join, bounded TTL/LRU cache, and `golang.org/x/sync/singleflight` request coalescing
- **Sub-class from TOC:** Real-time anomaly detection or rule-evaluation engines / Data enrichment
- **Problem Statement:**
  Events arrive with only `user_id` and `ip`, but downstream analytics require `account_tier` and `country`. Build a concurrent `Enricher` stage that looks up metadata from a slow `LookupClient` (`50ms` simulated latency), caches hits with a configurable TTL + negative caching for missing IDs, and deduplicates concurrent cache misses for the same key across worker goroutines.
- **Key Constraints & Acceptance Criteria:**
  - Use `singleflight.Group` so 50 concurrent events with the same cold `user_id` trigger **at most 1** upstream `LookupClient` call.
  - Bound cache size (evict oldest entries when full) and isolate cache locks from network I/O so slow lookups never block cache hits for other keys.
  - Write tests with an atomic call counter on a mock `LookupClient` proving: 100 concurrent requests for 5 hot keys issue only 5 upstream calls, TTL expiry triggers refresh, and upstream errors are propagated cleanly without poisoning the cache.

---

## Tier 3: Stream Consumers, Checkpointing & Stateful Processing

### 11. Crash-Safe Checkpointed Log File Tailer
- **Level:** Intermediate
- **Target Concept:** Offset checkpointing, partial-line buffering, and file rotation / truncation detection (`inode` + file size checks)
- **Sub-class from TOC:** Log and telemetry ingestion pipelines (Vector-style agents)
- **Problem Statement:**
  Build a file tailer `tailship` that watches an actively appended log file, emits complete lines as events, periodically persists `{inode, offset}` checkpoints atomically to a state file, and resumes from the exact byte offset after restart. Detect both **truncation** (`fileSize < savedOffset`, resetting offset to `0`) and **log rotation** (file path swapped to a new inode while finishing any unread tail of the rotated file if tracked, or resetting cleanly).
- **Key Constraints & Acceptance Criteria:**
  - Never emit an incomplete line that doesn't yet end in `\n` (unless flushed explicitly on EOF in batch mode); keep the partial bytes buffered until the rest of the line is written.
  - Persist checkpoints atomically (`WriteTemp` + `Rename`) only **after** the downstream sink acknowledges receipt (at-least-once guarantee).
  - Write tests in `t.TempDir()` simulating: partial line write → flush → restart from checkpoint, log truncation (`os.Truncate`), and log rotation (`os.Rename` + new file creation).

---

### 12. Partitioned Stream Consumer with Per-Key Ordering & Commit Watermarking
- **Level:** Intermediate
- **Target Concept:** Key-sharded concurrency (`hash(key) % workers`) paired with contiguous out-of-order offset commit tracking (Kafka-style consumer watermark)
- **Sub-class from TOC:** Stream consumers (Kafka, NATS, RabbitMQ, SQS workers)
- **Problem Statement:**
  A naive worker pool breaks per-entity ordering (e.g., `OrderCreated` and `OrderCancelled` for the same `order_id` processed out of order) and risks committing offset `105` before slower offset `102` finishes. Build an in-process `PartitionConsumer` that reads `(Partition, Offset, Key, Payload)` messages from a mock broker, routes each message deterministically to one of `N` key-sharded workers (preserving strict FIFO per `Key`), and tracks completed offsets to advance the committed offset **only** up to the highest contiguous completed sequence.
- **Key Constraints & Acceptance Criteria:**
  - If offsets `1, 2, 4, 5` complete while `3` is still running, the committed watermark must stay at `2`; the moment `3` completes, the watermark jumps straight to `5` (not `3`).
  - Handle graceful rebalance/shutdown: stop pulling new messages, drain in-flight per-key queues, and flush the final contiguous offset before exiting.
  - Write tests with artificially delayed processing for specific offsets proving: (a) same-key events always execute in exact arrival order under `-race`, and (b) contiguous commit watermark never skips an incomplete gap.

---

### 13. Event-Time Tumbling & Sliding Window Aggregator with Watermarks
- **Level:** Intermediate
- **Target Concept:** Event-time (vs. processing-time) windowing, monotonic watermark tracking, and allowed-lateness late-event routing
- **Sub-class from TOC:** Real-time anomaly detection or rule-evaluation engines on event streams
- **Problem Statement:**
  Network delays cause events to arrive out of order. Build an event-time `WindowAggregator` that groups numeric metric events (`Key`, `EventTime`, `Value`) into fixed tumbling windows (e.g., `[10:00, 10:01)`) or sliding windows (size `1m`, slide `15s`), maintains a watermark `W = maxEventTimeSeen - maxOutOfOrderness`, closes and emits finalized window summaries (`Count`, `Sum`, `Min`, `Max`) once `window.End <= W`, and routes events arriving after `window.End + allowedLateness` to a `lateEvents` side output.
- **Key Constraints & Acceptance Criteria:**
  - Base all window assignment and closing strictly on event timestamps and watermarks—never `time.Now()`—so replays of historical data are 100% deterministic.
  - Evict closed window state from memory immediately after emission (post `allowedLateness`) so long-running streams have bounded memory.
  - Write tests verifying: out-of-order events within `maxOutOfOrderness` land in the right window before emission, watermark advances monotonically, and truly late events hit the side output without resurrecting evicted windows.

---

### 14. Bounded-Memory Streaming Deduplicator (Exact Window + Bloom Pre-Filter)
- **Level:** Intermediate
- **Target Concept:** Duplicate suppression within a time/count horizon using an exact time-evicted index and a rotating/scalable Bloom filter
- **Sub-class from TOC:** Stream consumers / Data pipelines
- **Problem Statement:**
  At-least-once delivery guarantees duplicates. Build a `Deduplicator` stage with two interchangeable backends behind one interface (`Seen(eventID string, ts time.Time) bool`):
  1. **Exact sliding-window dedup:** retains `(eventID -> expiry)` in a ring/heap + map, evicting expired IDs in amortized `O(1)` time.
  2. **Two-generation rotating Bloom filter:** maintains `current` and `previous` bitsets (`hash/fnv` double hashing) that rotate every `window/2`, guaranteeing zero unbounded memory growth with configurable false-positive rate (`<0.1%`).
- **Key Constraints & Acceptance Criteria:**
  - Never let the exact map grow past `maxEntries` (evict oldest on capacity breach as well as TTL expiry) and clearly document the exact vs. probabilistic trade-off.
  - Implement a reusable `DedupStage` that emits unique events downstream and counts/routes duplicates to a metrics counter or duplicate sink.
  - Write tests verifying: identical IDs within window are suppressed, expired IDs after `window` are accepted again, Bloom filter memory stays constant over 100,000 unique IDs, and measured false-positive rate stays within target bounds.

---

### 15. Dead-Letter Queue (DLQ) Envelope & Selective Replay Tool
- **Level:** Intermediate
- **Target Concept:** Structured DLQ envelope wrapping, failure classification, max-retry quarantine, and idempotent stream replay
- **Sub-class from TOC:** Stream consumers / Log and telemetry ingestion pipelines
- **Problem Statement:**
  When bad payloads hit a pipeline, halting the whole stream causes outages while dropping them loses data. Build a `DLQRouter` and `replay` workflow: failed records are wrapped in a JSON `DLQEnvelope` (`id`, `stage`, `error`, `attempt`, `failed_at`, `raw_payload` base64/JSON) and written to a DLQ stream. A separate `Replay` runner reads the DLQ, optionally filters by `--stage` or `--since`, re-injects payloads into the pipeline (e.g., after a schema/rule fix), and moves records exceeding `maxAttempts` into a permanent `quarantine` sink.
- **Key Constraints & Acceptance Criteria:**
  - Preserve the **original raw bytes** untouched inside the envelope so a bug in a parser stage can be replayed cleanly after fixing the parser.
  - Increment `attempt` and append error history on repeated replay failures rather than looping infinitely.
  - Write end-to-end tests: fail 3 records in stage `"parse"`, fix the parser rule, run `Replay`, verify 2 succeed cleanly while 1 unfixable poison pill advances to `quarantine` at `attempt == maxAttempts`.

---

## Tier 4: Rule Engines, Telemetry Ingestion & High-Throughput Tuning

### 16. Real-Time Rule-Evaluation & Cooldown Alerting Engine
- **Level:** Intermediate
- **Target Concept:** Declarative rule compilation, stateful threshold/rate evaluation over streams, and alert deduplication/cooldown windows
- **Sub-class from TOC:** Real-time anomaly detection or rule-evaluation engines on event streams
- **Problem Statement:**
  Build a streaming rule engine `ruleeval` that loads JSON/YAML rules and evaluates incoming security/ops events in real time:
  - **Stateless match rules:** e.g., `status >= 500 && path startsWith "/checkout"`
  - **Stateful count-in-window rules:** e.g., `event == "login_failed"` occurs `>= 5` times within `60s` grouped by `actor_ip`
  Emit alerts with a per-`(rule_id, group_key)` **cooldown** so a sustained spike fires one alert per cooldown period instead of flooding PagerDuty with 10,000 alerts.
- **Key Constraints & Acceptance Criteria:**
  - Pre-compile rule predicates (typed field extractors / compiled regexes) at startup—never re-parse expressions or compile regexes per event!
  - Prune expired per-key sliding timestamps periodically so inactive `actor_ip` entries don't leak memory.
  - Write tests covering: multi-condition predicate matching, threshold trigger at exact `N`th event inside window (and non-trigger when spread past window), and cooldown suppression + re-arming after cooldown expires.

---

### 17. Single-Pass Streaming Anomaly Detector (Welford & EWMA Z-Score)
- **Level:** Intermediate
- **Target Concept:** `O(1)`-memory online numerical algorithms (Welford's online variance + Exponentially Weighted Moving Average) per metric series
- **Sub-class from TOC:** Real-time anomaly detection or rule-evaluation engines on event streams
- **Problem Statement:**
  Build a streaming telemetry anomaly detector `anomalydetect` that consumes `(SeriesKey, Timestamp, Value)` points and maintains independent online baselines per `SeriesKey` using Welford's algorithm (running `n`, `mean`, `M2` → `stddev`) and/or EWMA. Flag an `AnomalyAlert` whenever `|value - mean| / stddev > zThreshold` after a configurable `warmupCount` samples.
- **Key Constraints & Acceptance Criteria:**
  - Guard against `stddev == 0` (constant flatline streams) and `NaN`/`Inf` inputs without crashing or emitting bogus alerts.
  - Include a warm-up period (`n < warmupCount`) so early samples establish a baseline instead of false-alarming, and optionally skip updating the baseline with extreme outliers so spikes don't poison future detection.
  - Write tests verifying numerical accuracy of Welford variance against a naive two-pass reference calculation, zero false positives on steady Gaussian-like synthetic data, and immediate detection of injected 5-sigma spikes.

---

### 18. Mini Telemetry Collector (HTTP Ingestion, Memory Limiter & Fan-Out Exporters)
- **Level:** Intermediate
- **Target Concept:** OpenTelemetry-Collector-style Receiver → Processor → Fan-out Exporter architecture with admission-control backpressure (`429`)
- **Sub-class from TOC:** Log and telemetry ingestion pipelines (OpenTelemetry Collector, Vector-style agents)
- **Problem Statement:**
  Build a miniature `otelcol`-inspired collector service with:
  1. **HTTP/JSON Batch Receiver** (`POST /v1/logs`): decodes incoming log batches with bounded request size (`http.MaxBytesReader`).
  2. **Memory-Limiter / Queue Admission Gate:** refuses new batches with `429 Too Many Requests` + `Retry-After` header when buffered in-flight items exceed a high-water mark (preventing OOM under traffic bursts).
  3. **Processor & Fan-Out Dispatcher:** redacts configured attributes, batches items, and fans out clones concurrently to 2+ pluggable `Exporter`s (e.g., rotating JSON file exporter + failing/slow mock HTTP exporter) without one slow exporter starving a healthy one.
- **Key Constraints & Acceptance Criteria:**
  - Isolate exporter slowness with per-exporter bounded queues (and configurable drop-on-full vs. block policy) plus graceful shutdown flushing buffered batches on `SIGTERM`.
  - Expose internal self-observability counters (`received_total`, `refused_429_total`, `exported_total`, `dropped_total`) via `expvar` or `/metrics`.
  - Write integration tests using `httptest.NewServer` verifying: `202` normal ingestion, `429` backpressure when exporters stall and queue fills, independent fan-out delivery, and zero lost accepted logs on graceful `Shutdown()`.

---

### 19. Low-Allocation Hot-Path Pipeline Tuning with `sync.Pool` & Benchmarks
- **Level:** Intermediate
- **Target Concept:** Allocation profiling (`testing.B`, `b.ReportAllocs()`, `pprof`), `sync.Pool` buffer/struct reuse, and zero-copy `[]byte` parsing
- **Sub-class from TOC:** High-speed streaming I/O / Performance optimization
- **Problem Statement:**
  Start with a working but allocation-heavy baseline log-line parser & router (e.g., splitting lines with `strings.Split`, `fmt.Sprintf`, `encoding/json` into `map[string]any` per event) processing 100,000 structured key-value/JSON events. Profile it using `go test -bench . -benchmem -memprofile mem.out`, then refactor the hot path using `sync.Pool`, reusable `bytes.Buffer`/byte slices, and typed zero-alloc scanning to cut allocations per event by **≥80%**.
- **Key Constraints & Acceptance Criteria:**
  - Never retain references to pooled buffers or sliced sub-bytes past the lifetime of a single pooled item's use—zero data corruption when items are recycled!
  - Always reset pooled slices (`buf = buf[:0]`) and structs completely before `pool.Put(...)`, and avoid putting oversized buffers back into `sync.Pool` (cap max pooled capacity).
  - Include both the baseline (`ParseNaive`) and optimized (`ParseFast`) implementations side-by-side with `Benchmark*` tests and a differential fuzz/property test proving identical semantic output across edge-case inputs under `-race`.

---

### 20. External K-Way Merge Sort ETL for Datasets Larger Than RAM
- **Level:** Intermediate
- **Target Concept:** Bounded-memory external sorting using sorted run spilling and a `container/heap` K-way streaming min-heap merge
- **Sub-class from TOC:** Batch ETL jobs / Bounded memory pipelines
- **Problem Statement:**
  Build an external sorter `extsort` that sorts (and optionally deduplicates) a massive NDJSON or CSV dataset by a specified key (`timestamp` or `user_id`) under a strict in-memory budget (e.g., `maxChunkBytes = 1 MB`):
  1. **Run Generation Phase:** Read chunks up to `maxChunkBytes`, sort in RAM (`slices.SortFunc`), and spill sorted temporary chunk files to disk.
  2. **K-Way Merge Phase:** Open all spilled chunk files as streaming readers, push the head record of each chunk into a `container/heap` min-heap, and stream the global sorted order directly to the output writer in `O(K)` memory.
- **Key Constraints & Acceptance Criteria:**
  - Handle multi-pass merging (fan-in cap `maxOpenRuns`, e.g. `16`) if the number of spilled chunks exceeds OS open-file limits.
  - Clean up all temporary spill files reliably (`defer os.RemoveAll(tempDir)`), even when the merge aborts mid-way due to context cancellation or corrupt input.
  - Write tests with a tiny `maxChunkBytes` (e.g., `512` bytes forcing 10+ spilled runs and multi-pass merge) verifying exact sorted order, optional duplicate collapsing, and zero leftover temp files.

---

## Suggested Practice Workflow

For each problem:
1. **Scaffold:** Create a standalone module (e.g., `01-streamcopy/`) with clear stage interfaces (`Source`, `Transform`, `Sink`) and `_test.go` files.
2. **Test Streaming & Failure Paths First:** Exercise `iotest.OneByteReader`, slow/failing sinks, partial batches, and early `context.CancelFunc` triggers rather than only happy-path small files.
3. **Verify Race Safety & Allocation Budgets:**
   ```bash
   go test -v -race ./...
   go test -bench . -benchmem ./...
   ```
