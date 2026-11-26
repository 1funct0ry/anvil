# 03 — Distributed Systems and Cloud-Native Infrastructure Practice Problems

A curated set of **20 day-sized practice problems** for basic-to-intermediate Go programmers, mapped directly to **Section 3: Distributed Systems and Cloud-Native Infrastructure** in [TOC.md](./TOC.md).

Each problem is designed to:
- Be **solvable in a single day** (~2–6 hours including tests).
- Target **one specific distributed-systems or cloud-native infrastructure concept**.
- Build practical engineering fluency with state machines, binary storage formats, RPC/transport abstractions, failure handling (`if err != nil`), and deterministic testing of unreliable networks.

> [!TIP]
> **Golden Rule for Every Problem:** Distributed code breaks on partial failures, clock skew, and concurrency. Inject clocks (`func() time.Time`), abstract transports behind small interfaces so tests can simulate packet loss/partitions in-memory, and always run `go test -race -count=3 ./...`.

---

## Progression Overview

| Tier | Focus Area | Problems | Level |
|---|---|---|---|
| **Tier 1** | Clocks, Partitioning, Discovery & Secret Management | #1 – #5 | Basic |
| **Tier 2** | Storage Engines, Durability & Data Replication | #6 – #10 | Basic → Intermediate |
| **Tier 3** | Coordination, Control Planes & Consensus | #11 – #15 | Intermediate |
| **Tier 4** | Log Replication, Observability Agents & Chaos Testing | #16 – #20 | Intermediate |

---

## Tier 1: Clocks, Partitioning, Discovery & Secret Management

### 1. Lamport Logical Clock & Causal Event Sorter
- **Level:** Basic
- **Target Concept:** Logical time (`Lamport timestamps`) for causal event ordering without synchronized wall clocks
- **Sub-class from TOC:** Consensus and coordination services
- **Problem Statement:**
  Build a `LamportClock` (`Tick() uint64`, `Witness(remote uint64) uint64`, `Time() uint64`) and a distributed event logger across `N` simulated nodes. Each node performs local work (`Tick`), sends messages stamped with its current logical time, and updates its clock on receipt via `max(local, remote) + 1`. Write a `SortEvents(events []Event)` comparator that orders all collected cluster events by `(Timestamp, NodeID)` for a deterministic total order.
- **Key Constraints & Acceptance Criteria:**
  - Make `LamportClock` safe for concurrent use (`sync/atomic` `atomic.Uint64` compare-and-swap loop in `Witness`).
  - Never rely on `time.Now()` for causal ordering.
  - Write a test simulating a 3-node message chain (`A -> B -> C`) with intentionally skewed wall clocks and assert `ts(send) < ts(receive)` for every causal hop.

---

### 2. Consistent Hashing Ring with Virtual Nodes
- **Level:** Basic
- **Target Concept:** Consistent hashing (`hash/fnv` or `hash/crc32`), virtual nodes (vnodes), and minimal key redistribution
- **Sub-class from TOC:** Storage engines and distributed databases
- **Problem Statement:**
  Implement a `HashRing` supporting `AddNode(nodeID string)`, `RemoveNode(nodeID string)`, and `GetNode(key string) (string, error)` (plus `GetN(key string, n int) ([]string, error)` for `N` distinct replica nodes). Map each physical node to `V` virtual positions (e.g., `vnodes = 100`) on a `uint32` ring, store sorted hashes in a slice, and use binary search (`slices.BinarySearch` / `sort.Search`) with wrap-around to route keys.
- **Key Constraints & Acceptance Criteria:**
  - Ensure `GetN` skips duplicate virtual nodes belonging to the same physical node so replicas land on distinct machines.
  - Handle empty rings gracefully (`ErrEmptyRing`) and guard concurrent mutations/lookups with `sync.RWMutex`.
  - Write a test distributing 10,000 keys across 5 nodes, adding a 6th node, and asserting both low variance (std-dev within reasonable bounds) and that roughly ~1/6 of keys move rather than ~5/6 (`key % N`).

---

### 3. TTL-Based Service Registry & Heartbeat Reaper
- **Level:** Basic
- **Target Concept:** Lease-based service discovery (`Register`, `Renew`, `Discover`) and background TTL expiration
- **Sub-class from TOC:** Service discovery, configuration management, and secret stores
- **Problem Statement:**
  Build an in-memory service registry (with optional `net/http` JSON handlers) tracking `Instance{Service, ID, Addr, Metadata, ExpiresAt}`. Clients register with a TTL, periodically call `Renew(service, id)`, and query healthy instances via `Discover(service)`. A background reaper sweeps expired instances on a tick (or tests trigger sweeps deterministically via an injectable clock).
- **Key Constraints & Acceptance Criteria:**
  - Return defensive copies of `Instance` slices/maps from `Discover` so callers cannot mutate registry state.
  - Support an explicit `Deregister(service, id)` for graceful shutdown alongside automatic TTL eviction for crashed nodes.
  - Write tests using an injectable clock proving: active heartbeats keep an instance discoverable, missed heartbeats evict it right after TTL, and `Close()` stops the reaper goroutine cleanly.

---

### 4. SWIM-Style Gossip Membership Node
- **Level:** Basic
- **Target Concept:** Epidemic failure detection & membership dissemination (`Alive` / `Suspect` / `Dead` states and incarnation numbers)
- **Sub-class from TOC:** Cluster orchestration, scheduling, and control planes
- **Problem Statement:**
  Implement a lightweight SWIM-inspired cluster membership agent. Each node maintains a member table `{NodeID, Addr, State, Incarnation}` and runs a periodic protocol loop: pick a random peer, send a `Ping` (with piggybacked recent membership updates), and mark unresponsive peers as `Suspect` before transitioning them to `Dead` after a suspicion timeout—unless the target node refutes suspicion by incrementing its `Incarnation` number.
- **Key Constraints & Acceptance Criteria:**
  - Abstract message sending behind a `Transport` interface (`Send(to string, msg Message) (Message, error)`) so tests run a 5–8 node cluster in-memory with zero real sleep flakiness.
  - Enforce the state precedence rules (higher `Incarnation` always wins; for equal `Incarnation`, `Dead > Suspect > Alive`).
  - Write tests verifying membership convergence when nodes join, suspicion -> dead transition when one node is partitioned, and self-refutation when a falsely suspected node receives a `Suspect` gossip about itself.

---

### 5. Encrypted Envelope Secret Store with Key Rotation
- **Level:** Basic
- **Target Concept:** Envelope encryption (`crypto/aes`, `crypto/cipher.NewGCM`, random nonces) and master-key (KEK) rotation
- **Sub-class from TOC:** Service discovery, configuration management, and secret stores
- **Problem Statement:**
  Build a cloud-native `SecretStore` that stores secrets encrypted at rest using envelope encryption: each secret generates a fresh 32-byte Data Encryption Key (DEK) via `crypto/rand` to encrypt the secret payload with AES-256-GCM, and the DEK itself is encrypted ("wrapped") using the active Key Encryption Key (KEK) tagged with `KEKVersion`. Implement `Put(name string, plaintext []byte)`, `Get(name string) ([]byte, error)`, and `RotateKEK(newVersion string, newKEK [32]byte) error` which re-wraps stored DEKs without decrypting/re-encrypting every secret payload.
- **Key Constraints & Acceptance Criteria:**
  - Never reuse a GCM nonce with the same key; always generate fresh random nonces via `crypto/rand.Read`.
  - Use `cipher.AEAD` authenticated additional data (AAD, e.g., secret name + version) so ciphertext from one secret cannot be swapped into another.
  - Write tests verifying round-trip encryption, tamper detection (flipped ciphertext byte fails auth), and seamless decryption after `RotateKEK` even when the old KEK is removed.

---

## Tier 2: Storage Engines, Durability & Data Replication

### 6. Append-Only Write-Ahead Log (WAL) with CRC32 Checksums
- **Level:** Basic → Intermediate
- **Target Concept:** Crash-safe binary log framing (`[4B length][4B crc32][payload]`), `File.Sync()`, and torn-write recovery
- **Sub-class from TOC:** Storage engines and distributed databases
- **Problem Statement:**
  Implement a disk-backed `WAL` package (`Open(dir string)`, `Append(record []byte) (uint64, error)`, `ReadAll() ([][]byte, error)`, `TruncateBefore(offset)`) backed by `os.File`. Each entry is written as a length-prefixed binary frame protected by an IEEE/Castagnoli `hash/crc32` checksum and flushed to disk. On `Open`, scan existing records, validate checksums, and safely truncate any half-written/corrupted tail caused by a simulated crash mid-write.
- **Key Constraints & Acceptance Criteria:**
  - Write header + payload cleanly using `encoding/binary` (`BigEndian` or `LittleEndian`) and verify checksums on every read.
  - Distinguish between clean `io.EOF` at a record boundary and `io.ErrUnexpectedEOF` / CRC mismatch mid-record.
  - Write tests in `t.TempDir()` that append 50 records, manually corrupt/truncate the final bytes of the file, reopen the WAL, and assert all 49 intact records recover cleanly and new appends succeed.

---

### 7. LSM Memtable & SSTable Two-Way Compactor
- **Level:** Basic → Intermediate
- **Target Concept:** Log-Structured Merge-tree fundamentals: sorted memtable flush, immutable SSTables with sparse index, and tombstone compaction
- **Sub-class from TOC:** Storage engines and distributed databases
- **Problem Statement:**
  Build a miniature single-node storage engine supporting `Put(k, v string)`, `Delete(k string)`, and `Get(k string) (string, bool)`. Writes go into an in-memory sorted structure (`Memtable`); when `Memtable` exceeds `maxBytes`, flush it to an immutable on-disk `SSTable` file sorted by key with a small footer/index mapping keys to file offsets. Implement `Compact()` to merge multiple SSTables newest-first, discarding overwritten keys and dropping tombstones at the bottom level.
- **Key Constraints & Acceptance Criteria:**
  - Model deletions as explicit **tombstone** markers—never simply omit deleted keys from a newer SSTable, otherwise `Get` would fall through and resurrect stale values from older SSTables!
  - Search newest-to-oldest (Memtable -> newest SSTable -> oldest SSTable) on `Get`.
  - Write tests proving key overwrites return the latest value, `Delete` hides older on-disk values, and `Compact()` shrinks total disk size by removing stale versions and tombstones.

---

### 8. Quorum Key-Value Coordinator (`N` / `R` / `W` & Read Repair)
- **Level:** Basic → Intermediate
- **Target Concept:** Dynamo-style tunable quorum replication (`R + W > N`), concurrent scatter-gather writes/reads, and read repair
- **Sub-class from TOC:** Storage engines and distributed databases
- **Problem Statement:**
  Build a stateless `Coordinator` sitting in front of `N` replica `Store` nodes (e.g., `N = 3`, configurable `W = 2`, `R = 2`). Each value carries a monotonic version `(Version uint64, Value []byte)`.
  - `Put(ctx, key, val)`: Assigns a new version, fans out writes to all `N` replicas concurrently, and succeeds as soon as `W` replicas acknowledge (returning an error if fewer than `W` succeed before `ctx` expires).
  - `Get(ctx, key)`: Reads from at least `R` replicas, returns the value with the highest `Version`, and triggers background **read repair** to push that newest version to any lagging replicas observed during the read.
- **Key Constraints & Acceptance Criteria:**
  - Validate `R > 0 && W > 0 && R <= N && W <= N` at construction; document what happens when `R + W > N` vs `R + W <= N`.
  - Bound fan-out goroutines so slow/dead replicas do not block the caller once quorum `W`/`R` is reached (and do not leak goroutines).
  - Write tests injecting 1 failed replica (`Put` and `Get` still succeed with `N=3, W=2, R=2`), 2 failed replicas (quorum error), and stale replica recovery via read repair.

---

### 9. Anti-Entropy Sync with Merkle Trees
- **Level:** Intermediate
- **Target Concept:** Content-addressed Merkle tree comparison to locate and synchronize divergent key-value partitions with minimal bandwidth
- **Sub-class from TOC:** Storage engines and distributed databases
- **Problem Statement:**
  Suppose two replicas each hold 10,000 key-value pairs partitioned into `B` hash buckets (e.g., `B = 64` power-of-2 leaves). Build a `MerkleTree` over the bucket hashes (`crypto/sha256`), and implement a `DiffTrees(local, remote *MerkleTree) []int` traversal (or interactive RPC exchange) that descends only into subtrees whose hashes differ, returning the exact leaf bucket IDs that need re-syncing.
- **Key Constraints & Acceptance Criteria:**
  - Hash keys/values deterministically inside each bucket (sort keys before hashing so insertion order never alters the root hash).
  - Ensure identical datasets return 0 differing buckets in $O(1)$ root comparison, and 1 mutated key out of 10,000 inspects only $O(\log B)$ tree nodes instead of scanning all 10,000 keys.
  - Write tests comparing two 5,000-key replicas with 2 mutated keys and asserting only the affected buckets are exchanged to bring both replicas to identical root hashes.

---

### 10. Vector Clock Conflict Detector for Multi-Leader Writes
- **Level:** Intermediate
- **Target Concept:** Vector clocks (`HappensBefore`, `Equal`, `Concurrent`) for detecting sibling conflicts in leaderless/multi-leader stores
- **Sub-class from TOC:** Storage engines and distributed databases
- **Problem Statement:**
  Implement a `VectorClock` (`map[string]uint64`) with `Increment(nodeID string) VectorClock`, `Merge(other VectorClock) VectorClock`, and `Compare(other VectorClock) Relation` returning `Before`, `After`, `Equal`, or `Concurrent`. Integrate it into a small `VersionedKV` store where writes carry a context `VectorClock`: causally newer writes overwrite older values, while `Concurrent` writes are preserved as **siblings** for client resolution.
- **Key Constraints & Acceptance Criteria:**
  - Treat `VectorClock` operations as immutable (return new maps rather than mutating caller maps in-place) so concurrent callers never alias state.
  - Handle missing node entries as `0` cleanly during `Compare` and `Merge`.
  - Write tests covering: linear causal updates (single value), concurrent edits from Node A and Node B (returns 2 siblings), and a subsequent client merge write that supersedes both siblings.

---

## Tier 3: Coordination, Control Planes & Consensus

### 11. Lease-Based Distributed Lock & Fencing Token Service
- **Level:** Intermediate
- **Target Concept:** Distributed locks with TTL leases, safe unlock tokens, and monotonically increasing **fencing tokens**
- **Sub-class from TOC:** Consensus and coordination services
- **Problem Statement:**
  Build a `LockService` (and a companion `FencedStorage` mock) offering `Acquire(owner string, ttl time.Duration) (Lease, error)`, `Renew(leaseID string, ttl time.Duration) error`, and `Release(leaseID string, owner string) error`. Every successful `Acquire` issues a strictly increasing `FencingToken uint64`. `FencedStorage.Write(token uint64, data string)` tracks `lastSeenToken` per resource and rejects writes carrying a stale token (`token < lastSeenToken`).
- **Key Constraints & Acceptance Criteria:**
  - Never allow Client B to accidentally unlock Client A's lock, and never allow Client A to unlock after its lease expired and Client B re-acquired it (validate `leaseID` + `owner`).
  - Demonstrate the classic "GC pause / stalled client" scenario in a test: Client A acquires `token=1`, pauses past TTL, Client B acquires `token=2` and writes to `FencedStorage`, and Client A's delayed write with `token=1` is rejected with `ErrStaleFencingToken`.

---

### 12. MVCC Compare-And-Swap Config Store with `Watch` Streams
- **Level:** Intermediate
- **Target Concept:** Optimistic concurrency control (`ModRevision` CAS) and ordered prefix `Watch` event streams (etcd-style semantics)
- **Sub-class from TOC:** Service discovery, configuration management, and secret stores
- **Problem Statement:**
  Implement a versioned key-value configuration store with a global monotonic `Revision int64`. Support `Get(key)`, `Put(key, val)`, `CompareAndSwap(key, expectedPrevVal, newVal string, expectedModRev int64) (int64, bool)`, and `Watch(ctx context.Context, prefix string, startRev int64) <-chan WatchEvent`. Watchers receive historical events from `startRev` onwards followed seamlessly by live `PUT`/`DELETE` events until `ctx` cancels.
- **Key Constraints & Acceptance Criteria:**
  - Maintain an append-only (or bounded) revision history log so a client reconnecting with `startRev` does not miss updates between its initial `Get` and opening the `Watch`.
  - Protect slow watchers from blocking `Put` writers (bounded per-watcher channel + explicit lagged-watcher cancellation or ring policy).
  - Test concurrent CAS contention across 20 goroutines (only 1 succeeds per revision) and `Get` + `Watch(prefix, getRev+1)` gapless event delivery.

---

### 13. Kubernetes-Style Level-Triggered Reconciliation Controller
- **Level:** Intermediate
- **Target Concept:** Control-plane reconciliation loop: informers/watches feeding a deduplicating, rate-limited `WorkQueue`
- **Sub-class from TOC:** Cluster orchestration, scheduling, and control planes
- **Problem Statement:**
  Build a miniature declarative control plane managing `ReplicaSet` specs (`DesiredReplicas int`). Implement:
  1. A **deduplicating `WorkQueue`** (`Add`, `AddAfter`, `Get`, `Done`, `Forget`, `ShutDown`): if key `"web"` is enqueued 5 times while already queued, it is stored once; if already being processed by a worker, it is re-queued cleanly after `Done`.
  2. A **Reconciler** that reads current desired spec vs. actual running workers/pods, creates or terminates pods to converge toward desired state, and requeues with exponential backoff on transient errors.
- **Key Constraints & Acceptance Criteria:**
  - Implement **level-triggered** logic (reconcile full desired vs. actual state, not edge-triggered "+1/-1" deltas, so missed events still converge).
  - Ensure `WorkQueue.Get()` blocks until an item is ready or the queue shuts down, and `Done(key)` clears the "in-processing" marker safely.
  - Write tests verifying: burst duplicate `Add("web")` calls collapse into minimal reconciliations, transient errors trigger backoff retries until success, and scaling up/down converges to `Desired == Actual`.

---

### 14. Bin-Packing Node Scheduler with Predicates & Scoring
- **Level:** Intermediate
- **Target Concept:** Two-phase cluster scheduling (`Filter` predicates -> `Score` ranking -> atomic `Bind`)
- **Sub-class from TOC:** Cluster orchestration, scheduling, and control planes
- **Problem Statement:**
  Implement a `Scheduler` that places `Pod{ID, CPU, MemMB, RequiredLabels, Tolerations}` onto `Node{ID, AllocatableCPU, AllocatableMemMB, UsedCPU, UsedMemMB, Labels, Taints}`. Run two pluggable phases:
  1. **Filter (Predicates):** Eliminate nodes lacking CPU/memory, missing required node labels, or carrying untolerated `NoSchedule` taints.
  2. **Score (Priorities):** Score surviving nodes (implement both `LeastAllocated` spread and `MostAllocated` bin-packing strategies) and pick the highest-scoring node.
  Atomically bind the pod to the chosen node so concurrent scheduling attempts never double-book remaining capacity.
- **Key Constraints & Acceptance Criteria:**
  - Define clean `FilterPlugin` and `ScorePlugin` interfaces so rules compose cleanly without giant `if/else` monoliths.
  - Return a structured `ErrUnschedulable` explaining how many nodes failed each predicate when no node fits.
  - Write tests covering: taint/toleration filtering, bin-packing vs. spreading strategy differences, and 20 concurrent `Schedule` calls on tight node capacity ensuring total `UsedCPU <= AllocatableCPU` everywhere.

---

### 15. Raft Leader Election & Heartbeat State Machine
- **Level:** Intermediate
- **Target Concept:** Consensus state transitions (`Follower` / `Candidate` / `Leader`), term monotonicity, and split-vote recovery
- **Sub-class from TOC:** Consensus and coordination services (Raft, Paxos implementations)
- **Problem Statement:**
  Implement the **leader election** half of the Raft consensus protocol across `N` nodes (3 or 5) communicating via an in-memory `RPCTransport`:
  - Handle `RequestVote` (`Term`, `CandidateID`, `LastLogIndex`, `LastLogTerm`) and empty `AppendEntries` heartbeats.
  - Enforce Raft's core invariants: at most one vote per term (`votedFor`), stepping down immediately to `Follower` whenever any RPC request or response carries a higher `Term`, and randomized election timeouts (`[150ms, 300ms]` or deterministic step ticks).
- **Key Constraints & Acceptance Criteria:**
  - Decouple the pure state machine (`Step` / `Tick` or injectable timers) from network I/O so split votes and term updates are easy to test deterministically without flaky sleeps.
  - Require a strict majority (`N/2 + 1`) to become leader (never allow a minority partition to elect a leader).
  - Write tests verifying: initial election elects **exactly 1 leader**, crashing/partitioning the leader triggers a new election in a higher term, and a minority-partitioned old leader steps down when connectivity heals.

---

## Tier 4: Log Replication, Observability Agents & Chaos Testing

### 16. Raft Log Replication & Commit Index Advancement
- **Level:** Intermediate
- **Target Concept:** Consensus log consistency (`PrevLogIndex`/`PrevLogTerm`), conflict rollback, and majority `commitIndex` rules
- **Sub-class from TOC:** Consensus and coordination services (Raft, Paxos implementations)
- **Problem Statement:**
  Extend or build a focused Raft log-replication module around `AppendEntries(req) resp` and `Propose(cmd []byte) (index uint64, term uint64, isLeader bool)`. When a leader receives a command, it appends it locally and replicates via `AppendEntries` to followers (`NextIndex[peer]`, `MatchIndex[peer]`). If a follower's log diverges at `PrevLogIndex`, decrement `NextIndex` (or jump via conflict term hint), overwrite conflicting uncommitted entries on the follower, and advance `commitIndex` once a majority of nodes hold an entry from the **current term**.
- **Key Constraints & Acceptance Criteria:**
  - Enforce Raft's Figure 8 rule: a leader only commits entries from its *current* term directly by counting replicas (older-term entries are committed indirectly).
  - Never overwrite or truncate already-committed entries (`index <= commitIndex`).
  - Write tests verifying: normal replication across 5 nodes, follower catch-up after falling behind by 10 entries, and divergent uncommitted log truncation when a partitioned former leader rejoins.

---

### 17. Stateful File Tailer & Rotation-Safe Log Shipper
- **Level:** Intermediate
- **Target Concept:** Observability log-agent engineering: incremental byte-offset tailing, checkpoint persistence, and log-rotation detection
- **Sub-class from TOC:** Observability agents, metrics scrapers, and log shippers
- **Problem Statement:**
  Build a Filebeat/Vector-style `LogTailer` that watches a log file path, emits complete newline-terminated lines to a sink channel, and persists `{Inode/Fingerprint, Offset}` checkpoints atomically (write temp file + `os.Rename`) so restarts resume without re-shipping old lines. Detect both **log rotation by rename** (e.g., `app.log` moved to `app.log.1` and a new `app.log` created with a different inode/header) and **`copytruncate` rotation** (file size shrinks below `currentOffset`).
- **Key Constraints & Acceptance Criteria:**
  - Buffer partial lines that do not yet end in `\n` until the writer finishes flushing the newline.
  - Use `os.SameFile` / `syscall.Stat_t` (or a cross-platform first-line fingerprint fallback) to detect file replacement even if the new file quickly grows past the old offset.
  - Write tests in `t.TempDir()` covering: partial-line writes, agent restart resuming from exact checkpoint offset, file rename rotation, and truncation rotation.

---

### 18. Prometheus-Style Pull Metrics Scraper & Target Manager
- **Level:** Intermediate
- **Target Concept:** Dynamic target discovery, concurrent interval scraping with per-scrape deadlines, and text exposition parsing
- **Sub-class from TOC:** Observability agents, metrics scrapers, and log shippers
- **Problem Statement:**
  Build a lightweight pull-based metrics scraper `Scraper` that watches a target list (`UpdateTargets(targets []Target)`), runs one goroutine per active target scraping `/metrics` every `scrapeInterval` with a strict `scrapeTimeout` (`< scrapeInterval`), parses Prometheus text exposition lines (`metric_name{label="val"} 42.5`), and automatically synthesizes `up{target="..."} 1|0` and `scrape_duration_seconds` samples into a sink.
- **Key Constraints & Acceptance Criteria:**
  - Diff old vs. new target sets cleanly on `UpdateTargets`: stop removed targets' goroutines, leave unchanged targets running, and start new targets.
  - Ensure a hung/slow target never stalls other targets and always cancels via `context.WithTimeout` at `scrapeTimeout`.
  - Write tests using multiple `httptest.NewServer` targets verifying: valid metric parsing (with comments `# HELP`/`# TYPE` skipped), hanging target recording `up == 0`, and dynamic target removal stopping scrapes cleanly with zero leaked goroutines.

---

### 19. Distributed Trace Context Propagator (`traceparent`) & Span Collector
- **Level:** Intermediate
- **Target Concept:** W3C Trace Context (`traceparent`) wire propagation across HTTP boundaries and parent-child span DAG reconstruction
- **Sub-class from TOC:** Observability agents, metrics scrapers, and log shippers
- **Problem Statement:**
  Implement a lightweight distributed tracing library and in-memory span collector:
  1. Parse and serialize the W3C `traceparent` header (`00-<32-hex-trace-id>-<16-hex-span-id>-<2-hex-flags>`), generating `crypto/rand` IDs for root spans.
  2. Provide HTTP server middleware (extracts incoming `traceparent`, starts child span, stores in `r.Context()`) and an HTTP client `RoundTripper` (injects active span into outgoing `traceparent`).
  3. Build a `TraceAssembler` that collects async finished spans and reconstructs the parent-child span tree for any `TraceID`.
- **Key Constraints & Acceptance Criteria:**
  - Validate malformed `traceparent` headers strictly (version `00`, valid hex lengths, non-zero trace/span IDs) and fall back to starting a fresh root trace rather than crashing.
  - Propagate `TraceID` unchanged across a 3-hop chain (`API -> Auth -> Billing`) while giving each hop a unique `SpanID` linked via `ParentSpanID`.
  - Write an integration test chaining 3 `httptest.NewServer` services and asserting the collected spans form a connected tree rooted at `API` with identical `TraceID`.

---

### 20. Deterministic Network Partition & Chaos Transport Simulator
- **Level:** Intermediate
- **Target Concept:** Fault-injecting network simulator (`Drop`, `Delay`, `Reorder`, `Split` / `Heal` partitions) for verifying distributed protocols
- **Sub-class from TOC:** Cluster orchestration, scheduling, and control planes
- **Problem Statement:**
  Build a reusable `ChaosNetwork` message router implementing a `Send(ctx, from, to string, msg []byte) error` and `Recv(nodeID string) <-chan Packet` interface for distributed-systems tests. Support runtime fault rules:
  - Asymmetric/symmetric partitions: `Partition(groupA, groupB []string)` and `Heal()`.
  - Probabilistic packet drops (`dropRate float64`), packet duplication, and seeded jittered delivery latency (`math/rand/v2` with an explicit seed for 100% reproducible failure replays!).
- **Key Constraints & Acceptance Criteria:**
  - Seed all randomness explicitly (`rand.New(rand.NewPCG(seed1, seed2))`) so any failing chaos test can be replayed identically by printing the seed.
  - Make `Partition` support asymmetric rules (e.g., `A -> B` drops while `B -> A` succeeds) and concurrent safety under `-race`.
  - Write tests proving: deterministic replay (two runs with the same seed drop/delay the exact same packets), asymmetric partition enforcement, and full delivery restoration after `Heal()`.

---

## Suggested Practice Workflow

For each problem:
1. **Scaffold:** Create a standalone module or package (e.g., `06-wal/`) with `go.mod` and `_test.go` files.
2. **State Invariants First:** Before coding, write down the protocol/storage invariants (e.g., *"a minority partition can never elect a leader"*, *"committed log entries are never overwritten"*, *"tombstones shadow older SSTable keys"*).
3. **Test Failure Modes Deterministically:** Use injectable clocks, seeded `math/rand/v2`, `t.TempDir()`, and in-memory transports rather than flaky `time.Sleep` timing guesses.
4. **Verify Rigorously:**
   ```bash
   go test -v -race -count=5 ./...
   ```
