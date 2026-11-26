# 07 — DevOps, Automation, and Platform Engineering Practice Problems

A curated set of **20 day-sized practice problems** for basic-to-intermediate Go programmers, mapped directly to **Section 7: DevOps, Automation, and Platform Engineering** in [TOC.md](./TOC.md).

Each problem is designed to:
- Be **solvable in a single day** (~2–6 hours including tests).
- Target **one specific DevOps, automation, or platform engineering concept**.
- Build practical fluency with Go's cloud-native automation toolkit (`os/exec`, `net/http`, `net/http/httptrace`, `crypto/tls`, `crypto/x509`, `text/template`, `encoding/json`, `context`, Kubernetes controller patterns, and container-friendly static binaries).

> [!TIP]
> **Golden Rule for Every Problem:** Platform and automation code must be safe to re-run under partial failure. Design every mutating operation to be **idempotent**, support a `--dry-run` mode where side effects occur, avoid requiring live cloud credentials in unit tests (inject HTTP/SDK interfaces or use `httptest` and `t.TempDir()`), and verify everything with `go test -race ./...`.

---

## Progression Overview

| Tier | Focus Area | Problems | Level |
|---|---|---|---|
| **Tier 1** | CI/CD Runners, Containerization & Infrastructure Automation | #1 – #5 | Basic |
| **Tier 2** | Synthetic Monitoring, Load Testing & Chaos Engineering | #6 – #10 | Basic → Intermediate |
| **Tier 3** | Kubernetes Controllers, Operators & GitOps Engines | #11 – #15 | Intermediate |
| **Tier 4** | Internal Developer Platforms (IDPs), Cloud SDKs & Runbooks | #16 – #20 | Intermediate |

---

## Tier 1: CI/CD Runners, Containerization & Infrastructure Automation

### 1. Distroless Static Binary & Self-Contained `healthcheck` Subcommand
- **Level:** Basic
- **Target Concept:** `CGO_ENABLED=0` static compilation, `FROM scratch` / distroless container packaging, and self-probing CLI health checks
- **Sub-class from TOC:** Easy containerization (`FROM scratch` or distroless images yielding 10–30 MB containers)
- **Problem Statement:**
  Distroless and `FROM scratch` containers intentionally lack `/bin/sh`, `curl`, and `wget`, so standard Docker `HEALTHCHECK CMD curl ...` directives fail. Build a minimal HTTP service `distroless-svc` whose single binary operates in two modes:
  1. `serve` (default): starts an HTTP server with `/healthz` and `/readyz` endpoints and handles `SIGTERM`/`SIGINT` graceful shutdown.
  2. `healthcheck --url http://127.0.0.1:8080/healthz --timeout 2s`: executes an HTTP `GET` probe and exits `0` on `2xx` or `1` on any error/non-`2xx` status—letting the container invoke itself as its own health check.
- **Key Constraints & Acceptance Criteria:**
  - Include a multi-stage `Dockerfile` (`golang` builder with `CGO_ENABLED=0 GOOS=linux` + `-trimpath -ldflags="-s -w"` copied into `gcr.io/distroless/static-debian12:nonroot` or `scratch`, embedding CA certs if needed) and verify the resulting binary has zero dynamic library dependencies (`ldd` / `file`).
  - Ensure `healthcheck` bounds both dial and response time using `context.WithTimeout` and closes `resp.Body`.
  - Write unit tests covering `/healthz`, `/readyz` toggling, and the `healthcheck` exit-code behavior against an `httptest.NewServer`.

---

### 2. CI Pipeline Step Runner with Matrix Expansion & Secret Masking
- **Level:** Basic
- **Target Concept:** Build-matrix Cartesian product generation, sequential `os/exec` step execution, and streaming `io.Writer` secret redaction
- **Sub-class from TOC:** CI/CD runners and deployment pipelines
- **Problem Statement:**
  CI runners execute parameterized jobs across OS/version matrices while guaranteeing secrets never leak into build logs. Build a local runner `minici` that reads a JSON/YAML job spec containing `matrix` variables (e.g., `go: ["1.22", "1.23"]`, `os: ["linux", "darwin"]`), `secrets` (`map[string]string`), and ordered `steps` (`name`, `run`, `env`). Expand the matrix into concrete job combinations, execute each step via `os/exec` with merged environment variables, and wrap `stdout`/`stderr` in a `MaskingWriter` that replaces every secret value with `***` before writing logs.
- **Key Constraints & Acceptance Criteria:**
  - Handle chunked writes in `MaskingWriter`: if a secret is split across two consecutive `Write()` calls (e.g., `"tok"` then `"en123"`), buffer trailing partial-match prefixes safely and flush on `Close()` so secrets never slip across buffer boundaries!
  - Fail fast on the first non-zero step exit code (recording step duration and exit code per matrix leg) unless `continueOnError: true`.
  - Write tests covering: `2x3` matrix expansion, `continueOnError` semantics, secret masking across 1-byte/split writes, and cancellation via `context.Context`.

---

### 3. OCI Registry Manifest & Layer Digest Verifier
- **Level:** Basic
- **Target Concept:** OCI Distribution HTTP API (`WWW-Authenticate` Bearer token challenge-response), manifest/config JSON inspection, and SHA-256 digest verification
- **Sub-class from TOC:** Container tooling and deployment pipelines
- **Problem Statement:**
  Before deploying an image in an air-gapped or policy-enforced platform, automation must verify image manifests and layer integrity without pulling gigabytes through a Docker daemon. Build an `ocicheck` client that talks to an OCI-compliant registry over HTTP(S): handles `401 Unauthorized` by parsing `WWW-Authenticate: Bearer realm="...",service="...",scope="..."`, fetches a pull token, requests the image manifest (`Accept: application/vnd.oci.image.manifest.v1+json`), fetches the image config blob, and verifies the blob's actual `sha256:` digest matches `manifest.Config.Digest`.
- **Key Constraints & Acceptance Criteria:**
  - Compute the SHA-256 digest using `io.TeeReader` or streaming `sha256.New()` while decoding JSON—never load unbounded blobs blindly without checking `sha256` equality.
  - Handle OCI Image Index (multi-arch manifest list) by selecting the entry matching a target `os`/`arch` (e.g., `linux/amd64`).
  - Write `httptest.NewServer` tests simulating a mock OCI registry with Bearer token auth, multi-arch index resolution, and a tampered config blob that triggers `ErrDigestMismatch`.

---

### 4. Declarative Infrastructure Plan/Diff & DAG Apply Engine
- **Level:** Basic
- **Target Concept:** Desired-vs-actual state reconciliation (`Create`, `Update`, `Delete`, `NoOp`) and Kahn's topological sort for dependency-ordered execution
- **Sub-class from TOC:** Infrastructure automation tools (Terraform-style plan/apply)
- **Problem Statement:**
  Infrastructure tools separate **planning** (computing what needs to change) from **applying** (executing changes in dependency order). Build a declarative resource engine `infraapply` managing resources (`ID`, `Type`, `DependsOn []string`, `Spec map[string]string`). Given a `DesiredState` slice and a `CurrentState` slice, produce a deterministic `Plan` classifying each resource as `Create`, `Update` (with changed fields), `Delete` (in current but not desired), or `NoOp`, then execute `Create`/`Update` in topological order and `Delete` in **reverse** topological order.
- **Key Constraints & Acceptance Criteria:**
  - Reject dependency cycles (e.g., `A -> B -> A`) and dangling `DependsOn` references during `Plan()` before any mutation runs.
  - Support `--dry-run` (or `Apply(ctx, plan, DryRun: true)`) and stop downstream dependent creations if an upstream dependency fails during `Apply`.
  - Write tests covering: diamond dependency DAGs, reverse-order deletion (children deleted before parents), cycle detection, partial failure halting dependents, and idempotent second `Plan()` yielding all `NoOp`.

---

### 5. Automated TLS Certificate Expiry Auditor & Webhook Notifier
- **Level:** Basic
- **Target Concept:** Programmatic TLS handshake inspection (`tls.DialWithDialer`), X.509 chain/SAN validation, and threshold-based alert dispatch
- **Sub-class from TOC:** Infrastructure automation and reliability tooling
- **Problem Statement:**
  Expired TLS certificates cause silent outages across internal platforms. Build `certaudit` that concurrently probes a list of `host:port` endpoints (plus optional local `.pem` files), inspects `conn.ConnectionState().PeerCertificates`, extracts the leaf certificate's `Subject`, `DNSNames`, `Issuer`, and remaining lifetime (`NotAfter - now`), flags certificates expiring within `warnWindow` (e.g., `14 * 24h`) or `critWindow` (e.g., `48h`), and posts a deduplicated JSON summary to an alert webhook when warnings or errors exist.
- **Key Constraints & Acceptance Criteria:**
  - Set `InsecureSkipVerify: false` by default (using a configurable root CA pool so tests can inject an ephemeral test CA), while still capturing expiry and hostname-mismatch errors as structured report statuses rather than crashing the batch.
  - Always close the dialed `*tls.Conn` immediately after reading `ConnectionState()` and bound concurrency with a worker pool.
  - Generate ephemeral CAs and certs (`valid`, `expiring-soon`, `expired`, `wrong-SAN`) in Go tests using `crypto/ecdsa` + `crypto/x509` and verify exact status classification and webhook payload delivery.

---

## Tier 2: Synthetic Monitoring, Load Testing & Chaos Engineering

### 6. Multi-Protocol Synthetic Uptime Prober with `httptrace` Phase Breakdown
- **Level:** Basic → Intermediate
- **Target Concept:** `net/http/httptrace.ClientTrace` lifecycle hooks (DNS, TCP connect, TLS handshake, TTFB) and Prometheus text exposition format
- **Sub-class from TOC:** Chaos engineering tools, synthetic monitors, and load testers
- **Problem Statement:**
  Synthetic monitors don't just check "up or down"—they pinpoint *where* latency spiked. Build `synprobe`, a continuous prober supporting HTTP/HTTPS targets (with expected status code and substring body match) and raw TCP targets. Attach `httptrace.ClientTrace` to HTTP requests to measure `dns_duration_ms`, `tcp_connect_ms`, `tls_handshake_ms`, `ttfb_ms`, and `total_ms`, and expose aggregated probe status and phase timings on `/metrics` in valid Prometheus text format (`# TYPE ... gauge`).
- **Key Constraints & Acceptance Criteria:**
  - Disable HTTP keep-alives (`DisableKeepAlives: true` on a dedicated probe `http.Transport`) so every synthetic probe measures fresh DNS/TCP/TLS handshakes rather than reusing a cached socket!
  - Respect `context.WithTimeout` per probe and label metrics cleanly (`target`, `protocol`, `status`).
  - Write tests against `httptest.NewTLSServer` and a raw `net.Listen` TCP listener verifying non-zero TCP/TLS/TTFB timings, body assertion failures, and valid `/metrics` exposition output.

---

### 7. Open-Loop Constant-RPS Load Generator & HDR Percentile Reporter
- **Level:** Basic → Intermediate
- **Target Concept:** Avoiding coordinated omission via open-loop arrival pacing (`time.Ticker` + worker pool) and accurate percentile latency reporting (`p50`, `p95`, `p99`, `max`)
- **Sub-class from TOC:** Synthetic monitors and load testers
- **Problem Statement:**
  Naive load testers sleep *after* a request completes (closed-loop), which hides tail latency when a server stalls—a flaw known as **coordinated omission**. Build `loadgen`, an open-loop HTTP load generator targeting `targetRPS` for `duration` using a bounded pool of `maxWorkers`. A pacer dispatches request tokens at `1 / targetRPS` intervals: if all workers are busy because the backend slowed down, record the queue/drop or backpressure metric accurately without slowing down the clock, and print a final report (`total`, `2xx/4xx/5xx/err` counts, achieved RPS, `p50`/`p95`/`p99`/`max` latency).
- **Key Constraints & Acceptance Criteria:**
  - Reuse a tuned `http.Transport` (`MaxIdleConnsPerHost >= maxWorkers`) and always drain + close `resp.Body` (`io.Copy(io.Discard, resp.Body)`) so TCP connections actually pool instead of exhausting ephemeral ports!
  - Pre-allocate or synchronize latency samples cleanly without data races, and stop cleanly on `SIGINT` / `ctx.Done()`.
  - Write tests against an `httptest.NewServer` with deterministic artificial delay verifying achieved RPS within tolerance, accurate `p95`/`p99` latency ordering, and clean shutdown on early context cancellation.

---

### 8. HTTP Chaos Fault-Injection Middleware
- **Level:** Basic → Intermediate
- **Target Concept:** Probabilistic fault-injection rules (delay jitter, HTTP abort status, response corruption) with deterministic seeded randomness (`math/rand/v2`)
- **Sub-class from TOC:** Chaos engineering tools
- **Problem Statement:**
  Before running chaos tests in production, platform teams inject controlled faults into staging traffic. Build a `chaoshttp` `http.Handler` middleware configured with a list of `FaultRule`s (`PathPrefix`, `Method`, `HeaderMatch`, `Probability float64`, `DelayMin`/`DelayMax`, `AbortStatus int`, `BodyCorrupt bool`). On each incoming request, match rules deterministically or probabilistically using a concurrency-safe RNG, sleep for random jitter (canceling immediately if `r.Context().Done()` fires!), or short-circuit with `AbortStatus` / inject `X-Chaos-Injected: true`.
- **Key Constraints & Acceptance Criteria:**
  - Support an optional request-header override (e.g., `X-Chaos-Seed` or `X-Chaos-Force: abort`) gated by a config flag for reproducible integration debugging.
  - Never block on `time.Sleep` when the client disconnects—always `select` on `r.Context().Done()`.
  - Write tests using a fixed seed verifying: probability distribution convergence over 1,000 requests, context cancellation during injected delay, header-filtered rule matching, and zero interference when `Probability == 0`.

---

### 9. Cron Scheduler with Overlap Policies & Startup Jitter
- **Level:** Basic → Intermediate
- **Target Concept:** Cron schedule evaluation, concurrency-safe per-job overlap policies (`Allow`, `Skip`, `QueueOne`), and bounded jittered dispatch
- **Sub-class from TOC:** Automation and platform job scheduling
- **Problem Statement:**
  When 500 platform agents wake up at `00:00` sharp, they DDoS internal APIs; when a 1-minute job takes 90 seconds, naive tickers pile up overlapping executions. Build an in-process `CronRunner` supporting standard 5-field cron expressions (minute, hour, day-of-month, month, day-of-week—implementing at least `*`, exact values, ranges `1-5`, lists `1,3,5`, and step values `*/5`), configurable `Jitter` per job, and three `OverlapPolicy` modes: `Allow`, `SkipIfRunning`, and `QueueOne` (coalesce missed ticks into at most one pending run).
- **Key Constraints & Acceptance Criteria:**
  - Accept an injected `Clock` (`Now()`, `After()`) so tests run instantaneously across simulated hours/days without real-time waiting!
  - Track per-job execution metrics (`Runs`, `Skipped`, `Failures`, `LastDuration`) safely and drain active jobs on `Stop(ctx)`.
  - Write unit tests covering: cron parsing edge cases (step values, weekday wraparound, invalid expressions), `SkipIfRunning` dropping overlapping triggers, `QueueOne` running exactly one catch-up execution, and `Jitter` staying within `[0, maxJitter]`.

---

### 10. Automated Canary Rollout Metric Gate
- **Level:** Basic → Intermediate
- **Target Concept:** Progressive delivery metric evaluation (baseline vs. canary comparison), minimum-sample guards, and promote/rollback state transitions
- **Sub-class from TOC:** GitOps engines and deployment pipelines (Argo Rollouts / Flagger-style analysis)
- **Problem Statement:**
  Automated canary deployments promote or roll back based on live telemetry rather than gut feel. Build a `CanaryJudge` engine that runs periodic `EvaluationStep`s over a configurable `AnalysisWindow`, querying a `MetricSource` interface (`QueryErrorRate`, `QueryP99Latency`) for both `baseline` and `canary` revisions. Enforce configurable thresholds (e.g., canary error rate ≤ `baseline + maxDelta` and ≤ `absMaxErrorRate`, canary p99 ≤ `baseline * maxLatencyRatio`), require `minSampleCount` requests before failing on noisy tiny traffic, and emit a final verdict (`Promote`, `Rollback`, or `Inconclusive`) via a `RolloutHook`.
- **Key Constraints & Acceptance Criteria:**
  - Require `consecutiveFailures` (e.g., `2`) before triggering `Rollback` (unless a critical threshold is breached) and `requiredSuccessPasses` before `Promote`.
  - Include a full audit trail of every step's baseline/canary values and decision reason in the returned `AnalysisReport`.
  - Write deterministic tests with a scripted `MetricSource` covering: healthy promotion, error-spike rollback, low-traffic `Inconclusive` hold (avoiding false positives on 1-of-2 failed requests), and transient single-blip tolerance.

---

## Tier 3: Kubernetes Controllers, Operators & GitOps Engines

### 11. List-Watch Informer Cache & Rate-Limited Workqueue
- **Level:** Intermediate
- **Target Concept:** Kubernetes controller core mechanics—`List` + `Watch` (`ResourceVersion` bookmarking), local thread-safe object store, and deduplicating rate-limited `Workqueue`
- **Sub-class from TOC:** Kubernetes operators and custom controllers (`client-go` patterns)
- **Problem Statement:**
  Every Kubernetes controller runs on two pillars: a **Reflector/Informer** that lists initial objects and watches incremental `ADDED`/`MODIFIED`/`DELETED` events by `ResourceVersion`, and a **Workqueue** that deduplicates dirty keys (`namespace/name`) while applying exponential backoff on failures. Build a lightweight generic `Informer[T]` and `RateLimitingQueue` from scratch (talking to an injected `WatchClient` interface or NDJSON HTTP watch stream): populate the local cache, trigger `OnAdd`/`OnUpdate`/`OnDelete` handlers, enqueue keys into the queue, and handle `410 Gone` (expired `ResourceVersion`) by re-listing cleanly.
- **Key Constraints & Acceptance Criteria:**
  - Guarantee the `Workqueue` **coalesces** multiple rapid updates to the same key into a single pending item (until `Done(key)` is called) and never drops a key that was re-dirtied while currently being processed!
  - Implement per-key exponential backoff (`baseDelay * 2^failures`, capped at `maxDelay`) reset via `Forget(key)` on success.
  - Write `-race` tests covering: key deduplication under burst updates, re-enqueue while in-flight, exponential backoff progression, `410 Gone` watch relist recovery, and clean `ShutDown()`.

---

### 12. Kubernetes-Style Operator Reconciler with Finalizers & Status Conditions
- **Level:** Intermediate
- **Target Concept:** Idempotent level-triggered reconciliation, `Finalizers` for external resource cleanup, `OwnerReferences`, and `Status.Conditions` transitions
- **Sub-class from TOC:** Kubernetes operators and custom controllers (`controller-runtime`)
- **Problem Statement:**
  Build a custom resource reconciler `DatabaseReconciler` (either against a clean in-memory/HTTP API mock or `k8s.io/client-go/kubernetes/fake` + `sigs.k8s.io/controller-runtime/pkg/client/fake`) managing a `ManagedDB` CRD (`Spec: {Engine, SizeGB}`, `Status: {Phase, Conditions, Endpoint}`). On create/update, ensure a finalizer (`db.platform.io/cleanup`) is attached before calling an external `CloudDBProvider` to provision the DB, create/adopt a child `Secret` carrying `OwnerReference`, and update `Status.Conditions` (`Ready=True`). When `DeletionTimestamp` is set, tear down the external DB first, and remove the finalizer **only** after external deletion succeeds.
- **Key Constraints & Acceptance Criteria:**
  - Make `Reconcile(ctx, namespacedName)` 100% **idempotent**: calling it 5 times in a row when nothing changed must issue zero duplicate `CreateDB` calls!
  - Never lose external resources: if `CloudDBProvider.DeleteDB` fails during deletion, return an error so the workqueue retries while keeping the finalizer intact.
  - Write table-driven tests verifying: initial provisioning + finalizer addition, drift repair (child `Secret` deleted → recreated), graceful deletion with external cleanup failure + retry, and status condition transitions.

---

### 13. Validating & Mutating Admission Webhook Server
- **Level:** Intermediate
- **Target Concept:** HTTPS webhook server handling Kubernetes `AdmissionReview` (`v1`), RFC 6902 JSON Patch generation for mutations, and policy validation
- **Sub-class from TOC:** Kubernetes operators and platform guardrails
- **Problem Statement:**
  Platform teams enforce security and labeling standards at admission time using webhooks. Build an HTTPS server exposing `/validate` and `/mutate` endpoints accepting `AdmissionReview` JSON payloads (`Request.UID`, `Operation`, `Namespace`, `Object` raw JSON).
  - `/mutate`: if a Pod spec lacks `labels["team"]` or `securityContext.runAsNonRoot`, return `Allowed: true` with `PatchType: "JSONPatch"` and base64-encoded RFC 6902 JSON Patch operations (`add`/`replace`) injecting defaults.
  - `/validate`: reject Pods using `:latest` image tags, `privileged: true`, or missing CPU/memory `resources.limits` with `Allowed: false` and a clear human-readable `Status.Message` echoing the exact `Request.UID`.
- **Key Constraints & Acceptance Criteria:**
  - Echo `Response.UID = Request.UID` on every response (Kubernetes rejects mismatched UIDs), and skip `DELETE` operations cleanly unless configured otherwise.
  - Handle missing intermediate JSON objects safely when emitting JSON Patches (e.g., adding `/metadata/labels` map first if `labels` is absent rather than emitting an invalid patch path `/metadata/labels/team`).
  - Write `httptest.NewTLSServer` tests verifying valid JSON Patch application, rejection messages for `:latest` / privileged pods, and graceful handling of malformed `AdmissionReview` JSON.

---

### 14. GitOps Manifest Sync & Structural Drift Detector
- **Level:** Intermediate
- **Target Concept:** Multi-document YAML parsing, Kubernetes server-field normalization, structural diffing, and auto-prune / self-heal planning
- **Sub-class from TOC:** GitOps engines and deployment pipelines (e.g., Argo CD, Flux)
- **Problem Statement:**
  Comparing raw YAML from Git against live cluster state triggers endless false-positive diffs because servers populate `metadata.uid`, `resourceVersion`, `managedFields`, and `status`. Build a GitOps sync engine `gitopssync` that parses multi-document `---` YAML manifests from a local Git checkout directory, fetches live objects from a `ClusterStore` interface, strips server-managed/ignored paths before structural comparison, detects `OutOfSync` (missing, drifted, or extra orphaned resources), and executes `Sync(prune bool)` creating/patching drifted resources and optionally deleting orphans.
- **Key Constraints & Acceptance Criteria:**
  - Support resource-specific ignore paths (JSON pointer / dot-path, e.g., ignore `spec.replicas` when HPA manages scaling) alongside default Kubernetes server metadata stripping.
  - Order sync waves or namespaces before namespaced resources (`Namespace` / `CRD` applied before `Deployment` / `ConfigMap`).
  - Write tests covering: identical state despite `status`/`resourceVersion` differences (`Synced`), real `spec.image` drift detection + self-heal patch, and orphan resource handling with `prune=false` vs `prune=true`.

---

### 15. Multi-Environment Overlay Renderer & Policy Gate
- **Level:** Intermediate
- **Target Concept:** Deterministic `text/template` rendering (`missingkey=error`), recursive map deep-merging (`base` + `env` overlays), and pre-deploy schema/policy checks
- **Sub-class from TOC:** Internal platform APIs and self-service tooling
- **Problem Statement:**
  Application teams shouldn't copy-paste 500 lines of YAML per environment. Build `envrender`, a config compiler that loads a `base` values file plus an environment overlay (`dev.yaml`, `staging.yaml`, `prod.yaml`), deep-merges maps (overwriting scalars/slices cleanly while merging nested objects), renders Go templates (`text/template`) with `Option("missingkey=error")` and safe helper functions (`default`, `quote`, `indent`, `required`), and runs a post-render policy checker validating required fields (`serviceName`, `replicas >= 2` in `prod`, valid resource quantities).
- **Key Constraints & Acceptance Criteria:**
  - Fail immediately with the exact missing key name if a template references an undefined variable—never silently render `<no value>` into production manifests!
  - Make output deterministic (sorted map keys) so `git diff` on rendered manifests is clean across runs.
  - Write tests covering: deep-merge precedence, `missingkey=error` failure, `required` helper failure, `prod` policy enforcement, and deterministic byte-for-byte output across repeated runs.

---

## Tier 4: Internal Developer Platforms (IDPs), Cloud SDKs & Runbooks

### 16. Self-Service Platform API with `Idempotency-Key` & Async Operations
- **Level:** Intermediate
- **Target Concept:** Asynchronous REST resource provisioning (`202 Accepted` + `Operation` polling), `Idempotency-Key` deduplication with payload-hash checking, and worker state machine
- **Sub-class from TOC:** Internal platform APIs and self-service tooling
- **Problem Statement:**
  Provisioning databases, queues, or preview namespaces takes seconds or minutes, not milliseconds. Build an internal platform HTTP service `idp-api` exposing `POST /v1/environments`, `GET /v1/operations/{id}`, `GET /v1/environments/{id}`, and `DELETE /v1/environments/{id}`. `POST` validates the request, enforces an `Idempotency-Key` header (returning the original `202` response if repeated with the same payload, or `409 Conflict` if reused with a *different* payload!), enqueues provisioning onto a background worker, and transitions the operation through `Pending -> Running -> Succeeded | Failed`.
- **Key Constraints & Acceptance Criteria:**
  - Prevent concurrent duplicate races on the same `Idempotency-Key` (two simultaneous requests with the same key must execute provisioning **once**, not twice).
  - Return `Location: /v1/operations/{id}` and `Retry-After` headers on `202 Accepted`, and persist state behind a clean `Store` interface.
  - Write `-race` tests covering: concurrent duplicate `POST`s with identical `Idempotency-Key`, payload mismatch returning `409`, polling an async operation to `Succeeded`, and failed provisioning error propagation.

---

### 17. TTL-Bounded Ephemeral Preview Environment Reaper
- **Level:** Intermediate
- **Target Concept:** Lease/TTL expiration discovery, dependency-safe resource teardown, safety blast-radius caps (`maxDeletionsPerRun`), and dry-run reporting
- **Sub-class from TOC:** Internal developer platforms and cost/infrastructure automation
- **Problem Statement:**
  Pull-request preview environments pile up and burn cloud budgets when PRs are closed or abandoned. Build `envreaper` that scans provisioned resources from a `ResourceInventory` interface (each carrying `ID`, `Kind`, `Labels`, `CreatedAt`, `ExpiresAt`), identifies expired environments (`now > ExpiresAt` or `labels["pr-state"] == "closed"`) while skipping `labels["keep"] == "true"`, enforces a blast-radius safety cap (`maxDeletionsPerRun` so a clock/metadata bug cannot wipe every environment in production!), and deletes expired items in safe dependency order (`Service -> Deployment -> Namespace`).
- **Key Constraints & Acceptance Criteria:**
  - Support `--dry-run` returning the exact `ReapPlan` without calling `Delete()`, and require a protected-label check (never delete `env=prod` even if an `ExpiresAt` label exists).
  - Handle partial deletion failures gracefully: log and record failed deletions in the report while continuing to reap unrelated expired environments.
  - Write tests with an injected clock verifying: active vs. expired filtering, `keep=true` and `env=prod` immunity, blast-radius cap enforcement, dependency-ordered deletion, and partial-failure resilience.

---

### 18. Typed Infrastructure Resource Plugin (Schema, `PlanChange` & CRUD Lifecycle)
- **Level:** Intermediate
- **Target Concept:** Terraform-provider-style resource modeling (`Required`/`Optional`/`Computed`/`ForceNew` attributes), `PlanChange` diffing (`Update` vs. `Replace`), and CRUD state persistence
- **Sub-class from TOC:** Native SDKs for Terraform providers and infrastructure tooling
- **Problem Statement:**
  Infrastructure providers model every cloud object with strict attribute schemas and lifecycle hooks. Build a mini resource-provider framework + one concrete resource (`ServiceBucket`) implementing `Schema() map[string]AttrSpec`, `Validate(cfg)`, `PlanChange(prior, desired) (Diff, error)`, `Create(ctx, cfg)`, `Read(ctx, id)`, `Update(ctx, id, cfg)`, and `Delete(ctx, id)` against a mock backend API. Distinguish in-place mutable attributes (e.g., `tags`, `retention_days`) from immutable attributes marked `ForceNew: true` (e.g., `region`, `name`), which must plan a `RequiresReplace` action instead of an in-place `Update`.
- **Key Constraints & Acceptance Criteria:**
  - Implement drift detection in `Read`: if the remote backend returns `ErrNotFound` (someone deleted the resource out-of-band), clear the state ID cleanly so the next `PlanChange` schedules a fresh `Create` instead of crashing!
  - Reject setting `Computed`-only attributes in user config during `Validate`.
  - Write tests covering: schema validation errors, in-place `Update` diff, `ForceNew` triggering `RequiresReplace`, out-of-band deletion drift recovery, and full `Create -> Read -> Update -> Delete` round-trip.

---

### 19. Cloud SDK Cursor Paginator, Throttling Retryer & Tag-Compliance Auditor
- **Level:** Intermediate
- **Target Concept:** Paginated cloud SDK abstraction, token-aware exponential backoff on `429`/throttling errors, and bounded concurrent asset auditing
- **Sub-class from TOC:** Native SDKs for AWS, GCP, and platform compliance automation
- **Problem Statement:**
  Cloud APIs paginate large inventories behind opaque `NextToken` cursors and aggressively throttle (`429 TooManyRequests` / `ThrottlingException`) automated scanners. Build a compliance auditor `tagaudit` backed by a `CloudClient` interface (`ListResources(ctx, accountID, pageToken) (Page, error)`): wrap calls in a throttling-aware retryer (respecting `Retry-After` hints + full-jitter backoff), stream paginated results across multiple accounts concurrently using a bounded worker pool, and produce a compliance report checking required tags (`owner`, `cost-center`, `env`) plus disallowed public exposure flags.
- **Key Constraints & Acceptance Criteria:**
  - Guard against broken/infinite pagination loops (fail with `ErrPaginationLoop` if a `NextToken` repeats) and handle empty last pages cleanly.
  - Cancel all remaining account scans if the caller cancels `ctx`, while isolating single-account permission errors (`403 AccessDenied`) in the report instead of aborting the whole audit.
  - Write tests using a scripted mock `CloudClient` simulating: 3-page cursor traversal, `429` throttling with `Retry-After` recovery, pagination-loop detection, and multi-account concurrent auditing.

---

### 20. Guarded Automated Runbook & Incident Remediation Engine
- **Level:** Intermediate
- **Target Concept:** Declarative runbook state machine (diagnostic checks → guarded remediation actions), cooldown/blast-radius rate guards, and structured audit trail
- **Sub-class from TOC:** DevOps automation and self-healing platform engineering
- **Problem Statement:**
  Self-healing platforms run automated remediation runbooks when alerts fire—but unguarded automation can restart a healthy fleet into oblivion. Build `runbookd`, an engine that loads declarative runbooks (`TriggerAlert`, `Checks []CommandOrHTTP`, `Action`, `Cooldown time.Duration`, `MaxExecutionsPerHour int`, `RequiresApproval bool`). When an alert arrives, run diagnostic checks first: only if diagnostics confirm the failure, check cooldown and hourly execution budget (preventing remediation storms!), execute the remediation action (or pause in `AwaitingApproval` state until `Approve(incidentID)` is called), and record a tamper-evident JSON audit log of every step.
- **Key Constraints & Acceptance Criteria:**
  - Persist cooldown timestamps and hourly sliding-window counts per `(runbook, target)` so restarting `runbookd` or firing 50 duplicate alerts in 10 seconds triggers remediation **at most once** (`SkippedCooldown` / `SkippedRateLimit`).
  - Run diagnostic checks and remediation actions behind clean `Checker` / `Executor` interfaces with per-step timeouts.
  - Write tests covering: check-passed skipping unnecessary remediation, check-failed triggering remediation, cooldown & hourly-cap enforcement, manual approval gate (`Approve` / `Reject`), and full audit-log verification.

---

## Suggested Practice Workflow

For each problem:
1. **Scaffold:** Create a standalone Go module (e.g., `07-minici/`) with clean domain interfaces (`Store`, `Provider`, `MetricSource`, `Executor`) so core automation logic is 100% testable without real cloud accounts or live Kubernetes clusters.
2. **Design for Idempotency & Safety First:** Test `--dry-run`, duplicate calls, partial failures, malformed manifests/headers, throttling responses, and `SIGINT`/`context.Context` cancellation alongside the happy path.
3. **Verify Race Safety & Binary Hygiene:**
   ```bash
   go test -v -race ./...
   CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" ./...
   ```
