# Classes of Problems Best Solved by Go

Go (Golang) was designed at Google to solve large-scale software engineering challenges: slow build times, uncontrolled dependencies, poor multi-core utilization, and hard-to-maintain networked services. Because of its design choices—lightweight goroutines, CSP-style channels, a fast garbage collector, static single-binary compilation, and a batteries-included standard library—Go excels at specific classes of problems.

## Table of Contents

1. [Concurrency and Parallel Coordination Problems](#1-concurrency-and-parallel-coordination-problems)
2. [High-Throughput Network Services and APIs](#2-high-throughput-network-services-and-apis)
3. [Distributed Systems and Cloud-Native Infrastructure](#3-distributed-systems-and-cloud-native-infrastructure)
4. [CLI Tools and Developer Tooling](#4-cli-tools-and-developer-tooling)
5. [Data Pipelines, Streaming, and ETL](#5-data-pipelines-streaming-and-etl)
6. [Systems Programming and Proxies / Gateways](#6-systems-programming-and-proxies--gateways)
7. [DevOps, Automation, and Platform Engineering](#7-devops-automation-and-platform-engineering)
8. [When Go Is Not the Ideal Choice](#8-when-go-is-not-the-ideal-choice)

---

## 1. Concurrency and Parallel Coordination Problems

**Yes — concurrency is arguably Go's flagship problem domain.** Go was built from the ground up around Tony Hoare's Communicating Sequential Processes (CSP) model, treating concurrency as a first-class language primitive rather than a library afterthought.

### Sub-classes of Concurrency Problems Go Solves Best
- **Massive I/O-bound fan-out / fan-in:** Querying dozens of microservices, databases, or external APIs concurrently, aggregating results, and enforcing strict deadlines.
- **Worker pools and bounded parallelism:** Processing queues of jobs with controlled concurrency limits, backpressure, and graceful shutdown.
- **Pipeline architectures:** Multi-stage data processing where each stage runs independently and passes data downstream via channels.
- **Event-driven multiplexers and brokers:** Managing tens or hundreds of thousands of simultaneous connections (e.g., WebSockets, chat servers, pub/sub hubs) without thread-per-connection OS overhead.
- **Cancellation and timeout propagation:** Coordinating lifecycles across nested asynchronous operations so leaked work is avoided.

### Why Go Excels Here
- **Goroutines:** Start with a tiny (~2 KB) growable stack and are multiplexed onto OS threads by the Go runtime's M:N work-stealing scheduler. Spawning hundreds of thousands of goroutines on a single machine is practical.
- **Channels & `select`:** Provide safe message passing and non-blocking multiplexing across multiple concurrent event sources.
- **`context` package:** Standardized cancellation, deadline, and request-scoped value propagation across goroutine trees.
- **`sync` & `errgroup`:** Low-level primitives (`Mutex`, `RWMutex`, `WaitGroup`, `Once`, `atomic`) alongside structured concurrency patterns when shared memory or coordinated error handling is cleaner than channels.
- **Built-in race detector (`-race`):** Catches data races during testing and CI.

---

## 2. High-Throughput Network Services and APIs

Go's `net/http` server runs every incoming connection/request in its own goroutine, backed by an asynchronous `epoll`/`kqueue` network poller inside the Go runtime. You write straightforward, synchronous-looking code while getting non-blocking I/O scalability.

### Typical Problems
- REST, gRPC, and GraphQL microservices
- Real-time messaging backends (WebSockets, SSE, MQTT brokers)
- Webhook ingestion and high-volume event collectors
- Rate limiters, authentication services, and session stores

### Why Go Excels Here
- Production-ready `net/http`, `crypto/tls`, `encoding/json`, and `net` packages out of the box
- Predictable, low-latency tail performance (Go's concurrent tri-color mark-and-sweep GC targets sub-millisecond pauses)
- Low memory footprint per connection compared to JVM or thread-per-request runtimes

---

## 3. Distributed Systems and Cloud-Native Infrastructure

A huge portion of modern cloud infrastructure (Kubernetes, Docker, etcd, Prometheus, Consul, Terraform, CockroachDB, NATS) is written in Go.

### Typical Problems
- Cluster orchestration, scheduling, and control planes
- Consensus and coordination services (Raft, Paxos implementations)
- Service discovery, configuration management, and secret stores
- Observability agents, metrics scrapers, and log shippers
- Storage engines and distributed databases

### Why Go Excels Here
- Strong support for networking, RPC (gRPC/Protobuf), and concurrency
- Cross-compilation (`GOOS` / `GOARCH`) makes targeting Linux containers, ARM nodes, and multi-platform clusters effortless
- Explicit error handling (`if err != nil`) encourages resilient failure-mode design in unreliable networks
- Fast compilation keeps large multi-module infrastructure codebases productive

---

## 4. CLI Tools and Developer Tooling

Go has largely replaced C/C++ and scripting languages for building fast, portable command-line applications and developer tools.

### Typical Problems
- Cloud and infrastructure CLIs (`kubectl`, `gh`, `docker`, `terraform`, `hugo`)
- Linters, formatters, static analyzers, and code generators
- Build tools, task runners, and local dev environments
- File watchers, sync utilities, and backup tools

### Why Go Excels Here
- **Single static binary:** Zero runtime dependencies (no Python/Node/JVM version mismatches on end-user machines).
- **Near-instant startup:** Sub-millisecond cold start compared to interpreted or JIT runtimes.
- **Trivial cross-compilation:** Build binaries for macOS, Linux, and Windows from one machine with a single command.
- **Rich ecosystem:** Mature libraries like `cobra`, `urfave/cli`, `bubbletea` (TUIs), and Go's own `go/ast` & `go/parser` packages.

---

## 5. Data Pipelines, Streaming, and ETL

When workloads involve moving, transforming, validating, and routing large volumes of structured or semi-structured data between systems, Go hits a sweet spot between throughput and operational simplicity.

### Typical Problems
- Log and telemetry ingestion pipelines (e.g., OpenTelemetry Collector, Vector-style agents)
- Stream consumers (Kafka, NATS, RabbitMQ, SQS workers)
- Batch ETL jobs that parse CSV/JSON/Parquet and load into warehouses
- Real-time anomaly detection or rule-evaluation engines on event streams

### Why Go Excels Here
- High-speed streaming I/O (`io.Reader` / `io.Writer` composability)
- Easy multi-stage concurrent pipelines with bounded memory and backpressure
- Much faster execution and lower memory overhead than Python/Node, with far less ceremony than C++/Rust

---

## 6. Systems Programming and Proxies / Gateways

While Go uses garbage collection (making it unsuitable for hard real-time kernels), it sits very effectively in the "user-space systems" tier—especially network-facing infrastructure.

### Typical Problems
- Reverse proxies, API gateways, and load balancers (e.g., Traefik, Caddy)
- Service meshes and sidecar proxies
- DNS servers (e.g., CoreDNS), VPN/tunneling tools (e.g., Tailscale), and packet forwarders
- Container runtimes and sandboxing wrappers

### Why Go Excels Here
- Direct access to OS syscalls (`syscall`, `golang.org/x/sys`), raw sockets, and `io.Copy` zero-copy optimizations (`splice`/`sendfile`)
- Memory safety without manual pointer arithmetic bugs in security-sensitive network edges
- Built-in profiling and tracing (`pprof`, `runtime/trace`) for diagnosing CPU, memory, and goroutine bottlenecks in production

---

## 7. DevOps, Automation, and Platform Engineering

Internal developer platforms, CI/CD runners, Kubernetes operators, and infrastructure automation tools benefit directly from Go's readability and deployment model.

### Typical Problems
- Kubernetes operators and custom controllers (`controller-runtime`)
- GitOps engines and deployment pipelines (e.g., Argo CD, Flux)
- Chaos engineering tools, synthetic monitors, and load testers
- Internal platform APIs and self-service tooling

### Why Go Excels Here
- Small language spec—new engineers can read and contribute to unfamiliar Go services quickly
- Native SDKs for Kubernetes (`client-go`), AWS, GCP, Terraform providers, and Docker
- Easy containerization (`FROM scratch` or distroless images yielding 10–30 MB containers)

---

## 8. When Go Is Not the Ideal Choice

Understanding Go's boundaries helps clarify where it shines:

| Problem Class | Better Alternatives | Why |
|---|---|---|
| **Hard real-time / bare-metal / OS kernels** | Rust, C, C++ | Garbage collection pauses and runtime overhead are unacceptable. |
| **Ultra-low-latency HFT / game engines** | C++, Rust | Manual memory layout control, SIMD intrinsics, and zero-GC determinism matter. |
| **ML research, data science, rapid prototyping** | Python | Rich scientific ecosystem (PyTorch, NumPy, pandas) and interactive notebooks. |
| **Rich desktop/mobile GUIs & browser frontends** | Swift, Kotlin, TypeScript/JS | Go lacks first-class native UI frameworks (though WebAssembly and tools like Fyne exist). |
| **Heavy type-level domain modeling** | Rust, Scala, Haskell, TypeScript | Go favors simplicity over expressive algebraic data types and sum types. |

---

## Summary

Go is best chosen when a problem demands **high concurrency**, **networked reliability**, **predictable performance**, **fast iteration**, and **simple deployment**. Concurrency is not just one of the classes Go solves well—it is the core capability that unlocks Go's strength across backend services, distributed systems, streaming pipelines, and cloud infrastructure.

---

## Practice Tracks & Problem Index (140 Problems)


### Track 01: Concurrency and Parallel Coordination Practice Problems {#track-01}

| Tier | Focus Area | Problems | Level |
|---|---|---|---|
| **Tier 1** | Goroutines, `sync` Primitives & Memory Safety | #1 – #5 | Basic |
| **Tier 2** | Channels, `select` & Non-Blocking Patterns | #6 – #10 | Basic → Intermediate |
| **Tier 3** | Pipelines, Fan-Out / Fan-In & Worker Pools | #11 – #14 | Intermediate |
| **Tier 4** | Context, Structured Concurrency & Coordination | #15 – #20 | Intermediate |

| ID | Problem | Difficulty |
|---|---|---|
| `01.01` | [Concurrent TCP Port Scanner (`portscan`)](./PROBLEMS/01.01-PORT-SCANNER.md) | Basic |
| `01.02` | [Thread-Safe URL Hit Counter & Race Fixer (`hittracker`)](./PROBLEMS/01.02-HIT-TRACKER.md) | Basic |
| `01.03` | [Read-Heavy Feature Flag Cache (`flagcache`)](./PROBLEMS/01.03-FLAG-CACHE.md) | Basic |
| `01.04` | [Lock-Free Request ID Generator & Maintenance Switch (`gatekeeper`)](./PROBLEMS/01.04-GATEKEEPER.md) | Basic |
| `01.05` | [Idempotent Lazy Config Loader (`secretloader`)](./PROBLEMS/01.05-SECRET-LOADER.md) | Basic |
| `01.06` | [Deterministic Ring Token Passer (`ringtoken`)](./PROBLEMS/01.06-DETERMINISTIC-RING-TOKEN-PASSER.md) | Basic |
| `01.07` | [Hybrid Size-or-Time Log Batcher (`logbatcher`)](./PROBLEMS/01.07-HYBRID-LOG-BATCHER.md) | Basic → Intermediate |
| `01.08` | [Load-Shedding Telemetry Emitter (`telemetry-emitter`)](./PROBLEMS/01.08-LOAD-SHEDDING-TELEMETRY-EMITTER.md) | Basic → Intermediate |
| `01.09` | [Hedged Mirror Query (`mirrorfetch`)](./PROBLEMS/01.09-HEDGED-MIRROR-QUERY.md) | Intermediate |
| `01.10` | [Token-Bucket Rate Limiter (`ratelimit`)](./PROBLEMS/01.10-TOKEN-BUCKET-RATE-LIMITER.md) | Intermediate |
| `01.11` | [Four-Stage Streaming Log Pipeline (`logpipe`)](./PROBLEMS/01.11-STREAMING-LOG-PIPELINE.md) | Intermediate |
| `01.12` | [Parallel Directory Word-Frequency Analyzer (`wordfreq`)](./PROBLEMS/01.12-PARALLEL-WORD-FREQUENCY.md) | Intermediate |
| `01.13` | [Bounded Worker Pool with Graceful Drain (`workpool`)](./PROBLEMS/01.13-BOUNDED-WORKER-POOL.md) | Intermediate |
| `01.14` | [Semaphore-Bounded Concurrent URL Fetcher (`urlfetch`)](./PROBLEMS/01.14-SEMAPHORE-URL-FETCHER.md) | Intermediate |
| `01.15` | [Cascading RPC Tree & Zero-Leak Verifier (`rpctree`)](./PROBLEMS/01.15-CASCADING-RPC-TREE.md) | Intermediate |
| `01.16` | [Fail-Fast Microservice Page Assembler (`dashload`)](./PROBLEMS/01.16-FAIL-FAST-DASHBOARD.md) | Intermediate |
| `01.17` | [Cache Stampede Preventer — Singleflight from Scratch (`coalesce`)](./PROBLEMS/01.17-SINGLEFLIGHT-GROUP.md) | Intermediate |
| `01.18` | [In-Memory Pub/Sub Topic Broker with Slow-Consumer Isolation (`pubsub`)](./PROBLEMS/01.18-PUBSUB-TOPIC-BROKER.md) | Intermediate |
| `01.19` | [Graceful HTTP Server & Background Worker Coordinator (`svcgrace`)](./PROBLEMS/01.19-GRACEFUL-SERVICE-COORDINATOR.md) | Intermediate |
| `01.20` | [Bounded Blocking Ring Buffer with `sync.Cond` (`ringbuf`)](./PROBLEMS/01.20-BLOCKING-RING-BUFFER.md) | Intermediate |


### Track 02: High-Throughput Network Services and APIs Practice Problems {#track-02}

| Tier | Focus Area | Problems | Level |
|---|---|---|---|
| **Tier 1** | Core HTTP Routing, JSON & Streaming I/O | #1 – #5 | Basic |
| **Tier 2** | Resilient Clients, Timeouts, TLS & Low-Allocation Hot Paths | #6 – #10 | Basic → Intermediate |
| **Tier 3** | Real-Time Messaging, Rate Limiting, Auth & Batching | #11 – #15 | Intermediate |
| **Tier 4** | Raw TCP Framing, gRPC, Backpressure & Observability | #16 – #20 | Intermediate |

| ID | Problem | Difficulty |
|---|---|---|
| `02.01` | [RESTful Book Catalog with Go 1.22+ `http.ServeMux` (`booksvc`)](./PROBLEMS/02.01-BOOK-CATALOG.md) | Basic |
| `02.02` | [Strict JSON API Decoder & Structured Error Responder (`ordersvc`)](./PROBLEMS/02.02-STRICT-JSON-DECODER.md) | Basic |
| `02.03` | [Composable HTTP Middleware Chain & Status Recorder (`mwsvc`)](./PROBLEMS/02.03-MIDDLEWARE-CHAIN.md) | Basic |
| `02.04` | [Embedded Static Server with `ETag` Conditional Caching (`assetsvc`)](./PROBLEMS/02.04-EMBEDDED-ETAG-SERVER.md) | Basic |
| `02.05` | [Streaming NDJSON Exporter & Bounded Chunked Uploader (`streamsvc`)](./PROBLEMS/02.05-STREAMING-NDJSON.md) | Basic |
| `02.06` | [Slowloris-Proof HTTP Server & Connection-Pooled Client (`poolsvc`)](./PROBLEMS/02.06-HARDENED-SERVER-POOLED-CLIENT.md) | Basic → Intermediate |
| `02.07` | [Idempotent Retry `http.RoundTripper` with Jittered Backoff (`retryctl`)](./PROBLEMS/02.07-RETRY-ROUNDTRIPPER.md) | Basic → Intermediate |
| `02.08` | [Mutual TLS (mTLS) Service & In-Memory PKI Test Harness (`mtlssvc`)](./PROBLEMS/02.08-MTLS-SERVICE.md) | Intermediate |
| `02.09` | [HMAC-Signed Webhook Receiver & Replay Guard (`hooksvc`)](./PROBLEMS/02.09-HMAC-WEBHOOK-RECEIVER.md) | Intermediate |
| `02.10` | [Zero-Allocation JSON Hot Path with `sync.Pool` (`pooljson`)](./PROBLEMS/02.10-SYNC-POOL-JSON.md) | Intermediate |
| `02.11` | [Server-Sent Events (SSE) Live Feed with `Last-Event-ID` Resume (`ssefeed`)](./PROBLEMS/02.11-SSE-LIVE-FEED.md) | Intermediate |
| `02.12` | [WebSocket Broadcast Room with Ping/Pong Heartbeats (`wsroom`)](./PROBLEMS/02.12-WEBSOCKET-ROOMS.md) | Intermediate |
| `02.13` | [Per-Client Sliding-Window HTTP Rate Limiter Middleware (`ratelimitd`)](./PROBLEMS/02.13-HTTP-RATE-LIMITER.md) | Intermediate |
| `02.14` | [HMAC Bearer Token Auth & Cookie Session Service (`authsvc`)](./PROBLEMS/02.14-HMAC-BEARER-AUTH.md) | Intermediate |
| `02.15` | [Micro-Batched DataLoader Endpoint (`dataloader`)](./PROBLEMS/02.15-MICRO-BATCHED-DATALOADER.md) | Intermediate |
| `02.16` | [Length-Prefixed Binary TCP Protocol Server (`tcpkv`)](./PROBLEMS/02.16-LENGTH-PREFIXED-TCP.md) | Intermediate |
| `02.17` | [Unary & Server-Streaming gRPC Service with Interceptors (`priceticker`)](./PROBLEMS/02.17-GRPC-PRICE-TICKER.md) | Intermediate |
| `02.18` | [High-Volume Event Collector with Bounded Queue & Load Shedding (`eventcollector`)](./PROBLEMS/02.18-EVENT-COLLECTOR.md) | Intermediate |
| `02.19` | [Circuit-Breaker `http.RoundTripper` for Upstream Calls (`cbprobe`)](./PROBLEMS/02.19-CIRCUIT-BREAKER-TRANSPORT.md) | Intermediate |
| `02.20` | [Production Observability: `log/slog`, Metrics & Isolated `pprof` (`obsapi`)](./PROBLEMS/02.20-OBSERVABILITY-ADMIN-MUX.md) | Intermediate |


### Track 03: Distributed Systems and Cloud-Native Infrastructure Practice Problems {#track-03}

| Tier | Focus Area | Problems | Level |
|---|---|---|---|
| **Tier 1** | Clocks, Partitioning, Discovery & Secret Management | #1 – #5 | Basic |
| **Tier 2** | Storage Engines, Durability & Data Replication | #6 – #10 | Basic → Intermediate |
| **Tier 3** | Coordination, Control Planes & Consensus | #11 – #15 | Intermediate |
| **Tier 4** | Log Replication, Observability Agents & Chaos Testing | #16 – #20 | Intermediate |

| ID | Problem | Difficulty |
|---|---|---|
| `03.01` | [Lamport Logical Clock & Causal Event Sorter (`lamportctl`)](./PROBLEMS/03.01-LAMPORT-CLOCK.md) | Basic |
| `03.02` | [Consistent Hashing Ring with Virtual Nodes (`hashringctl`)](./PROBLEMS/03.02-CONSISTENT-HASH-RING.md) | Basic |
| `03.03` | [TTL-Based Service Registry & Heartbeat Reaper (`regctl`)](./PROBLEMS/03.03-TTL-SERVICE-REGISTRY.md) | Basic |
| `03.04` | [SWIM-Style Gossip Membership Node (`swimctl`)](./PROBLEMS/03.04-SWIM-GOSSIP-MEMBERSHIP.md) | Basic |
| `03.05` | [Encrypted Envelope Secret Store with Key Rotation (`envsecctl`)](./PROBLEMS/03.05-ENVELOPE-SECRET-STORE.md) | Basic |
| `03.06` | [Append-Only Write-Ahead Log (WAL) with CRC32 Checksums (`walctl`)](./PROBLEMS/03.06-WRITE-AHEAD-LOG.md) | Basic → Intermediate |
| `03.07` | [LSM Memtable & SSTable Two-Way Compactor (`lsmctl`)](./PROBLEMS/03.07-LSM-MEMTABLE-COMPACTOR.md) | Basic → Intermediate |
| `03.08` | [Quorum Key-Value Coordinator (`N` / `R` / `W` & Read Repair) (`quorumctl`)](./PROBLEMS/03.08-QUORUM-KV-COORDINATOR.md) | Basic → Intermediate |
| `03.09` | [Anti-Entropy Sync with Merkle Trees (`merklectl`)](./PROBLEMS/03.09-MERKLE-ANTI-ENTROPY.md) | Intermediate |
| `03.10` | [Vector Clock Conflict Detector for Multi-Leader Writes (`vclockctl`)](./PROBLEMS/03.10-VECTOR-CLOCK-CONFLICTS.md) | Intermediate |
| `03.11` | [Lease-Based Distributed Lock & Fencing Token Service (`lockctl`)](./PROBLEMS/03.11-LEASE-DISTRIBUTED-LOCK.md) | Intermediate |
| `03.12` | [MVCC Compare-And-Swap Config Store with `Watch` Streams (`mvccctl`)](./PROBLEMS/03.12-MVCC-CAS-WATCH-STORE.md) | Intermediate |
| `03.13` | [Kubernetes-Style Level-Triggered Reconciliation Controller (`reconcilectl`)](./PROBLEMS/03.13-K8S-RECONCILE-CONTROLLER.md) | Intermediate |
| `03.14` | [Bin-Packing Node Scheduler with Predicates & Scoring (`schedctl`)](./PROBLEMS/03.14-BINPACK-NODE-SCHEDULER.md) | Intermediate |
| `03.15` | [Raft Leader Election & Heartbeat State Machine (`raftelectctl`)](./PROBLEMS/03.15-RAFT-LEADER-ELECTION.md) | Intermediate |
| `03.16` | [Raft Log Replication & Commit Index Advancement (`raftlogctl`)](./PROBLEMS/03.16-RAFT-LOG-REPLICATION.md) | Intermediate |
| `03.17` | [Stateful File Tailer & Rotation-Safe Log Shipper (`logtailctl`)](./PROBLEMS/03.17-STATEFUL-LOG-TAILER.md) | Intermediate |
| `03.18` | [Prometheus-Style Pull Metrics Scraper & Target Manager (`scrapectl`)](./PROBLEMS/03.18-PROMETHEUS-PULL-SCRAPER.md) | Intermediate |
| `03.19` | [Distributed Trace Context Propagator (`traceparent`) & Span Collector (`tracectl`)](./PROBLEMS/03.19-W3C-TRACE-PROPAGATOR.md) | Intermediate |
| `03.20` | [Deterministic Network Partition & Chaos Transport Simulator (`chaosnetctl`)](./PROBLEMS/03.20-CHAOS-NETWORK-SIMULATOR.md) | Intermediate |


### Track 04: CLI Tools and Developer Tooling Practice Problems {#track-04}

| Tier | Focus Area | Problems | Level |
|---|---|---|---|
| **Tier 1** | CLI Ergonomics, Flags, Streams & Cross-Platform Files | #1 – #5 | Basic |
| **Tier 2** | Process Execution, File Watching & Task Runners | #6 – #10 | Basic → Intermediate |
| **Tier 3** | AST Parsing, Linters, Formatters & Code Generators | #11 – #15 | Intermediate |
| **Tier 4** | TUIs, Local Dev Environments & Production CLI Polish | #16 – #20 | Intermediate |

| ID | Problem | Difficulty |
|---|---|---|
| `04.01` | [Unix-Style Pipe-Friendly `grep`-Lite Filter (`ggrep`)](./PROBLEMS/04.01-GGREP-FILTER.md) | Basic |
| `04.02` | [Layered Config & Subcommand CLI (`projctl`)](./PROBLEMS/04.02-PROJCTL-CONFIG.md) | Basic |
| `04.03` | [Multi-Format Output Renderer (`svcctl`)](./PROBLEMS/04.03-SVCCTL-OUTPUT.md) | Basic |
| `04.04` | [Build-Info Version Injector, `embed` Assets & Cross-Compile Matrix (`bootgen`)](./PROBLEMS/04.04-BOOTGEN-EMBED.md) | Basic |
| `04.05` | [Atomic File Replacer & Safe Backup Utility (`safesed`)](./PROBLEMS/04.05-SAFESED-ATOMIC.md) | Basic |
| `04.06` | [Signal-Aware Subprocess Runner with Live Stream Prefixing (`runbox`)](./PROBLEMS/04.06-RUNBOX-SUBPROCESS.md) | Basic → Intermediate |
| `04.07` | [Debounced File Watcher & Auto-Rebuild Trigger (`watchdo`)](./PROBLEMS/04.07-WATCHDO-DEBOUNCE.md) | Basic → Intermediate |
| `04.08` | [DAG-Based Task Runner (`taskgo`)](./PROBLEMS/04.08-TASKGO-DAG.md) | Intermediate |
| `04.09` | [Content-Addressed Incremental Backup & Snapshot CLI (`snapbak`)](./PROBLEMS/04.09-SNAPBAK-BACKUP.md) | Intermediate |
| `04.10` | [Dynamic Shell Autocompletion & Docs Generator (`envctl`)](./PROBLEMS/04.10-ENVCTL-COMPLETION.md) | Basic → Intermediate |
| `04.11` | [Custom Go AST Linter (`golintlite`)](./PROBLEMS/04.11-GOLINTLITE-AST.md) | Intermediate |
| `04.12` | [`go/analysis` Static Analyzer with `SuggestedFix` & `analysistest` (`vetcheck`)](./PROBLEMS/04.12-VETCHECK-ANALYSIS.md) | Intermediate |
| `04.13` | [Comment-Preserving AST Rewriter & Import Grouper (`impfmt`)](./PROBLEMS/04.13-IMPFMT-REWRITER.md) | Intermediate |
| `04.14` | [`//go:generate` Enum Stringer & JSON/Text Codec Generator (`enumgen`)](./PROBLEMS/04.14-ENUMGEN-CODEGEN.md) | Intermediate |
| `04.15` | [JSON-Schema-to-Go Typed Struct Code Generator (`schemagen`)](./PROBLEMS/04.15-SCHEMAGEN-CODEGEN.md) | Intermediate |
| `04.16` | [Interactive Terminal Log Explorer (`loglens`)](./PROBLEMS/04.16-LOGLENS-TUI.md) | Intermediate |
| `04.17` | [Multi-Service Local Dev Orchestrator (`devup`)](./PROBLEMS/04.17-DEVUP-PROCFILE.md) | Intermediate |
| `04.18` | [Resumable Concurrent Downloader with TTY Progress Bars (`dlfetch`)](./PROBLEMS/04.18-DLFETCH-DOWNLOADER.md) | Intermediate |
| `04.19` | [Staged-Diff Secret Scanner & Git Pre-Commit Hook (`keyguard`)](./PROBLEMS/04.19-KEYGUARD-SCANNER.md) | Intermediate |
| `04.20` | [`kubectl`-Style Plugin Dispatcher & Checksum-Verified Self-Updater (`anvilctl`)](./PROBLEMS/04.20-ANVILCTL-PLUGINS.md) | Intermediate |


### Track 05: Data Pipelines, Streaming, and ETL Practice Problems {#track-05}

| Tier | Focus Area | Problems | Level |
|---|---|---|---|
| **Tier 1** | Streaming I/O, Parsers & Memory-Bounded ETL Foundations | #1 – #5 | Basic |
| **Tier 2** | Multi-Stage Pipelines, Backpressure, Batching & Sinks | #6 – #10 | Basic → Intermediate |
| **Tier 3** | Stream Consumers, Checkpointing & Stateful Processing | #11 – #15 | Intermediate |
| **Tier 4** | Rule Engines, Telemetry Ingestion & High-Throughput Tuning | #16 – #20 | Intermediate |

| ID | Problem | Difficulty |
|---|---|---|
| `05.01` | [Composable `io.Reader` / `io.Writer` Compression & Checksum Pipeline (`streamcopy`)](./PROBLEMS/05.01-STREAMCOPY-PIPELINE.md) | Basic |
| `05.02` | [Streaming CSV-to-NDJSON Converter with Type Coercion & Bad-Row Split (`csv2ndjson`)](./PROBLEMS/05.02-CSV2NDJSON-CONVERTER.md) | Basic |
| `05.03` | [Memory-Bounded Token-by-Token JSON Array Streamer (`jsonagg`)](./PROBLEMS/05.03-JSONAGG-STREAMER.md) | Basic |
| `05.04` | [Stateful Multi-Line Log Frame Scanner (`logframe`)](./PROBLEMS/05.04-LOGFRAME-SCANNER.md) | Basic |
| `05.05` | [Declarative Record Validator & Deterministic PII Redactor (`sanitize`)](./PROBLEMS/05.05-SANITIZE-REDACTOR.md) | Basic |
| `05.06` | [Backpressured Multi-Stage Concurrent Pipeline with Early Cancellation (`pipeflow`)](./PROBLEMS/05.06-PIPEFLOW-BACKPRESSURE.md) | Basic → Intermediate |
| `05.07` | [Dual-Trigger Batcher (`maxSize` OR `maxWait`) with Clean Tail Flush (`batcher`)](./PROBLEMS/05.07-DUAL-TRIGGER-BATCHER.md) | Basic → Intermediate |
| `05.08` | [Idempotent Batch Warehouse Loader with Exponential Backoff & DLQ (`whload`)](./PROBLEMS/05.08-WHLOAD-UPSERT-DLQ.md) | Basic → Intermediate |
| `05.09` | [Time- & Size-Partitioned Compressed Sink Writer (`partsink`)](./PROBLEMS/05.09-PARTITIONED-SINK.md) | Intermediate |
| `05.10` | [Stream Enrichment Stage with TTL Cache & `singleflight` (`enricher`)](./PROBLEMS/05.10-STREAM-ENRICHER-SINGLEFLIGHT.md) | Intermediate |
| `05.11` | [Crash-Safe Checkpointed Log File Tailer (`tailship`)](./PROBLEMS/05.11-TAILSHIP-CHECKPOINT.md) | Intermediate |
| `05.12` | [Partitioned Stream Consumer with Per-Key Ordering & Commit Watermarking (`partcons`)](./PROBLEMS/05.12-PARTITION-CONSUMER-WATERMARK.md) | Intermediate |
| `05.13` | [Event-Time Tumbling & Sliding Window Aggregator with Watermarks (`winagg`)](./PROBLEMS/05.13-WINAGG-WATERMARKS.md) | Intermediate |
| `05.14` | [Bounded-Memory Streaming Deduplicator (`dedup`)](./PROBLEMS/05.14-STREAM-DEDUP-BLOOM.md) | Intermediate |
| `05.15` | [Dead-Letter Queue (DLQ) Envelope & Selective Replay Tool (`dlqctl`)](./PROBLEMS/05.15-DLQ-ENVELOPE-REPLAY.md) | Intermediate |
| `05.16` | [Real-Time Rule-Evaluation & Cooldown Alerting Engine (`ruleeval`)](./PROBLEMS/05.16-RULEEVAL-ALERTING.md) | Intermediate |
| `05.17` | [Single-Pass Streaming Anomaly Detector (`anomalydetect`)](./PROBLEMS/05.17-ANOMALYDETECT-WELFORD.md) | Intermediate |
| `05.18` | [Mini Telemetry Collector (`otelmini`)](./PROBLEMS/05.18-OTELMINI-COLLECTOR.md) | Intermediate |
| `05.19` | [Low-Allocation Hot-Path Pipeline Tuning (`fastlog`)](./PROBLEMS/05.19-FASTLOG-SYNCPOOL.md) | Intermediate |
| `05.20` | [External K-Way Merge Sort ETL (`extsort`)](./PROBLEMS/05.20-EXTSORT-KWAY-MERGE.md) | Intermediate |


### Track 06: Systems Programming and Proxies / Gateways Practice Problems {#track-06}

| Tier | Focus Area | Problems | Level |
|---|---|---|---|
| **Tier 1** | OS Primitives, File Descriptors, Processes & Zero-Copy I/O | #1 – #5 | Basic |
| **Tier 2** | Layer-4 Proxies, Load Balancers & Packet Forwarders | #6 – #10 | Basic → Intermediate |
| **Tier 3** | Layer-7 Reverse Proxies, API Gateways & TLS | #11 – #15 | Intermediate |
| **Tier 4** | DNS, Tunneling Protocols, Sandboxing & Diagnostics | #16 – #20 | Intermediate |

| ID | Problem | Difficulty |
|---|---|---|
| `06.01` | [Zero-Copy File & Socket Transfer (`zcopy`)](./PROBLEMS/06.01-ZCOPY-SENDFILE.md) | Basic |
| `06.02` | [Unix Domain Socket (`AF_UNIX`) Local IPC Daemon & Peer Credentials (`unixctl`)](./PROBLEMS/06.02-UNIXCTL-PEERCRED.md) | Basic |
| `06.03` | [Process Supervisor & Graceful Signal Forwarder (`procguard`)](./PROBLEMS/06.03-PROCGUARD-SUPERVISOR.md) | Basic |
| `06.04` | [Memory-Mapped (`mmap`) Fixed-Record Binary Reader (`mmapidx`)](./PROBLEMS/06.04-MMAPIDX-READER.md) | Basic |
| `06.05` | [Advisory File Lock (`flock`) & Atomic Lockfile Guard (`flockguard`)](./PROBLEMS/06.05-FLOCK-LOCKFILE.md) | Basic |
| `06.06` | [Bidirectional TCP Port Forwarder with Half-Close (`tcprelay`)](./PROBLEMS/06.06-TCPRELAY-HALFCLOSE.md) | Basic → Intermediate |
| `06.07` | [UDP Packet Forwarder with NAT Session Table & Idle Eviction (`udpproxy`)](./PROBLEMS/06.07-UDPPROXY-NAT.md) | Basic → Intermediate |
| `06.08` | [Layer-4 TCP Load Balancer with Active Health Checks & Least-Connections (`l4lb`)](./PROBLEMS/06.08-L4LB-HEALTHCHECK.md) | Basic → Intermediate |
| `06.09` | [Token-Bucket Bandwidth Shaper (`bwshape`)](./PROBLEMS/06.09-BWSHAPE-THROTTLER.md) | Basic → Intermediate |
| `06.10` | [PROXY Protocol v1 Header Injector & Parser (`proxyproto`)](./PROBLEMS/06.10-PROXYPROTO-V1.md) | Basic → Intermediate |
| `06.11` | [Custom `httputil.ReverseProxy` with Host/Prefix Routing & Streaming Hygiene (`apigw`)](./PROBLEMS/06.11-APIGW-REVERSEPROXY.md) | Intermediate |
| `06.12` | [Resilient Gateway Transport: Circuit Breaker & Safe Retries (`resilientgw`)](./PROBLEMS/06.12-RESILIENT-TRANSPORT.md) | Intermediate |
| `06.13` | [Zero-Downtime Dynamic Route Reload & Graceful Server Drain (`reloadgw`)](./PROBLEMS/06.13-RELOADGW-DRAIN.md) | Intermediate |
| `06.14` | [mTLS Edge Termination & Verified Client-Identity Header Proxy (`mtlsedge`)](./PROBLEMS/06.14-MTLS-EDGEPROXY.md) | Intermediate |
| `06.15` | [WebSocket & HTTP/1.1 `Upgrade` Tunneling Proxy (`wstunnel`)](./PROBLEMS/06.15-WSUPGRADE-TUNNEL.md) | Intermediate |
| `06.16` | [Wire-Format Caching DNS Forwarder (`minidns`)](./PROBLEMS/06.16-MINIDNS-FORWARDER.md) | Intermediate |
| `06.17` | [SOCKS5 Proxy Server (`RFC 1928` / `RFC 1929` Auth + `CONNECT`) (`socks5d`)](./PROBLEMS/06.17-SOCKS5D-PROXY.md) | Intermediate |
| `06.18` | [Multiplexed Stream-Over-TCP Tunnel (`muxd`)](./PROBLEMS/06.18-YAMUX-MUXTUNNEL.md) | Intermediate |
| `06.19` | [User-Space Process Sandbox Runner (`sandboxrun`)](./PROBLEMS/06.19-SANDBOXRUN-RLIMIT.md) | Intermediate |
| `06.20` | [Proxy Bottleneck & Leak Diagnostics Lab (`leakyproxy`)](./PROBLEMS/06.20-LEAKYPROXY-DIAGNOSTICS.md) | Intermediate |


### Track 07: DevOps, Automation, and Platform Engineering Practice Problems {#track-07}

| Tier | Focus Area | Problems | Level |
|---|---|---|---|
| **Tier 1** | CI/CD Runners, Containerization & Infrastructure Automation | #1 – #5 | Basic |
| **Tier 2** | Synthetic Monitoring, Load Testing & Chaos Engineering | #6 – #10 | Basic → Intermediate |
| **Tier 3** | Kubernetes Controllers, Operators & GitOps Engines | #11 – #15 | Intermediate |
| **Tier 4** | Internal Developer Platforms (IDPs), Cloud SDKs & Runbooks | #16 – #20 | Intermediate |

| ID | Problem | Difficulty |
|---|---|---|
| `07.01` | [Distroless Static Binary & Self-Contained `healthcheck` Subcommand (`distroless-svc`)](./PROBLEMS/07.01-DISTROLESS-HEALTHCHECK.md) | Basic |
| `07.02` | [CI Pipeline Step Runner with Matrix Expansion & Secret Masking (`minici`)](./PROBLEMS/07.02-CI-MATRIX-RUNNER.md) | Basic |
| `07.03` | [OCI Registry Manifest & Layer Digest Verifier (`ocicheck`)](./PROBLEMS/07.03-OCI-DIGEST-VERIFIER.md) | Basic |
| `07.04` | [Declarative Infrastructure Plan/Diff & DAG Apply Engine (`infraapply`)](./PROBLEMS/07.04-INFRA-DAG-APPLY.md) | Basic |
| `07.05` | [Automated TLS Certificate Expiry Auditor & Webhook Notifier (`certaudit`)](./PROBLEMS/07.05-TLS-CERT-AUDITOR.md) | Basic |
| `07.06` | [Multi-Protocol Synthetic Uptime Prober with `httptrace` Phase Breakdown (`synprobe`)](./PROBLEMS/07.06-SYNTHETIC-PROBER.md) | Basic → Intermediate |
| `07.07` | [Open-Loop Constant-RPS Load Generator & HDR Percentile Reporter (`loadgen`)](./PROBLEMS/07.07-OPEN-LOOP-LOADGEN.md) | Basic → Intermediate |
| `07.08` | [HTTP Chaos Fault-Injection Middleware (`chaoshttp`)](./PROBLEMS/07.08-HTTP-CHAOS-MIDDLEWARE.md) | Basic → Intermediate |
| `07.09` | [Cron Scheduler with Overlap Policies & Startup Jitter (`cronrunner`)](./PROBLEMS/07.09-CRON-OVERLAP-JITTER.md) | Basic → Intermediate |
| `07.10` | [Automated Canary Rollout Metric Gate (`canarygate`)](./PROBLEMS/07.10-CANARY-METRIC-GATE.md) | Basic → Intermediate |
| `07.11` | [List-Watch Informer Cache & Rate-Limited Workqueue (`kubeinformer`)](./PROBLEMS/07.11-KUBE-INFORMER-QUEUE.md) | Intermediate |
| `07.12` | [Kubernetes-Style Operator Reconciler with Finalizers & Status Conditions (`dboperator`)](./PROBLEMS/07.12-DB-OPERATOR-RECONCILER.md) | Intermediate |
| `07.13` | [Validating & Mutating Admission Webhook Server (`admitguard`)](./PROBLEMS/07.13-ADMISSION-WEBHOOK-SERVER.md) | Intermediate |
| `07.14` | [GitOps Manifest Sync & Structural Drift Detector (`gitopssync`)](./PROBLEMS/07.14-GITOPS-MANIFEST-SYNC.md) | Intermediate |
| `07.15` | [Multi-Environment Overlay Renderer & Policy Gate (`envrender`)](./PROBLEMS/07.15-ENV-OVERLAY-RENDERER.md) | Intermediate |
| `07.16` | [Self-Service Platform API with `Idempotency-Key` & Async Operations (`idp-api`)](./PROBLEMS/07.16-IDP-ASYNC-API.md) | Intermediate |
| `07.17` | [TTL-Bounded Ephemeral Preview Environment Reaper (`envreaper`)](./PROBLEMS/07.17-EPHEMERAL-ENV-REAPER.md) | Intermediate |
| `07.18` | [Typed Infrastructure Resource Plugin (Schema, `PlanChange` & CRUD Lifecycle) (`tfmini`)](./PROBLEMS/07.18-TYPED-RESOURCE-PLUGIN.md) | Intermediate |
| `07.19` | [Cloud SDK Cursor Paginator, Throttling Retryer & Tag-Compliance Auditor (`tagaudit`)](./PROBLEMS/07.19-CLOUD-TAG-AUDITOR.md) | Intermediate |
| `07.20` | [Guarded Automated Runbook & Incident Remediation Engine (`runbookd`)](./PROBLEMS/07.20-GUARDED-RUNBOOK-ENGINE.md) | Intermediate |
