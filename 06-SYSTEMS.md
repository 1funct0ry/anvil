# 06 — Systems Programming and Proxies / Gateways Practice Problems

A curated set of **20 day-sized practice problems** for basic-to-intermediate Go programmers, mapped directly to **Section 6: Systems Programming and Proxies / Gateways** in [TOC.md](./TOC.md).

Each problem is designed to:
- Be **solvable in a single day** (~2–6 hours including tests).
- Target **one specific systems, networking, protocol, or proxy concept**.
- Build practical fluency with Go's user-space systems toolkit (`net`, `net/http/httputil`, `crypto/tls`, `encoding/binary`, `os/exec`, `syscall`, `golang.org/x/sys/unix`, `sync/atomic`, `runtime/pprof`, `runtime/trace`) and production network-edge patterns.

> [!TIP]
> **Golden Rule for Every Problem:** Treat network listeners (`127.0.0.1:0` ephemeral ports), file paths (`t.TempDir()`), and shutdown contexts (`context.Context`) as injected dependencies. Always close every `net.Conn`, `os.File`, and `resp.Body`, test failure and timeout paths explicitly, and verify zero leaked goroutines or file descriptors under `go test -race ./...`.

---

## Progression Overview

| Tier | Focus Area | Problems | Level |
|---|---|---|---|
| **Tier 1** | OS Primitives, File Descriptors, Processes & Zero-Copy I/O | #1 – #5 | Basic |
| **Tier 2** | Layer-4 Proxies, Load Balancers & Packet Forwarders | #6 – #10 | Basic → Intermediate |
| **Tier 3** | Layer-7 Reverse Proxies, API Gateways & TLS | #11 – #15 | Intermediate |
| **Tier 4** | DNS, Tunneling Protocols, Sandboxing & Diagnostics | #16 – #20 | Intermediate |

---

## Tier 1: OS Primitives, File Descriptors, Processes & Zero-Copy I/O

### 1. Zero-Copy File & Socket Transfer (`io.Copy` / `sendfile` Fast Path)
- **Level:** Basic
- **Target Concept:** `io.ReaderFrom` / `io.WriterTo` interface dispatch, kernel `sendfile`/`splice` fast paths in `net.TCPConn`, and scatter-gather I/O (`net.Buffers` / `writev`)
- **Sub-class from TOC:** Direct access to OS syscalls and `io.Copy` zero-copy optimizations (`splice`/`sendfile`)
- **Problem Statement:**
  In Go, `io.Copy(tcpConn, file)` bypasses user-space buffers via the OS `sendfile` syscall because `*net.TCPConn` implements `io.ReaderFrom` and `*os.File` implements `io.WriterTo`—until someone wraps `file` in a custom `io.Reader` and silently defeats the optimization. Build a high-throughput file/header sender `zcopy` that writes an HTTP-like header slice followed by a file body over TCP using `net.Buffers` (`writev`) for headers and preserving `io.Copy` zero-copy for the file payload, alongside a counting wrapper that implements `io.WriterTo` cleanly without disabling `sendfile` (or benchmarks the exact throughput difference).
- **Key Constraints & Acceptance Criteria:**
  - Compare three implementations on a 64 MB temporary file over loopback TCP: (a) naive `io.Copy` through a `bytes.Reader`/opaque wrapper, (b) `io.CopyBuffer` with a 64 KB buffer, and (c) direct `*os.File` -> `*net.TCPConn` + `net.Buffers` header framing.
  - Ensure partial writes and `io.ErrShortWrite` are handled cleanly and every transferred byte matches a SHA-256 digest on the receiving end.
  - Write `Benchmark*` tests (`go test -bench . -benchmem`) proving lower CPU/allocations for the fast path and functional tests verifying exact byte integrity.

---

### 2. Unix Domain Socket (`AF_UNIX`) Local IPC Daemon & Peer Credentials
- **Level:** Basic
- **Target Concept:** `net.UnixListener` / `AF_UNIX` stream sockets, safe stale-socket cleanup, and OS peer credential inspection (`syscall.RawConn`)
- **Sub-class from TOC:** User-space systems infrastructure / local control planes
- **Problem Statement:**
  Daemons like Docker, systemd, and Envoy expose local admin APIs over Unix domain sockets instead of localhost TCP. Build a local IPC server `unixctl` listening on a `.sock` path that accepts simple line-delimited JSON commands (`{"cmd":"ping"}`, `{"cmd":"stats"}`), sets restrictive permissions (`0600`), safely cleans up stale socket files from crashed runs without deleting a *live* daemon's socket, and inspects the connecting client's OS UID/GID (and PID where supported by the OS) using `conn.SyscallConn()` + `unix.GetsockoptUcred` (Linux) / `unix.Getpeereid` (macOS/BSD).
- **Key Constraints & Acceptance Criteria:**
  - Before removing an existing `.sock` file at startup, attempt a quick `net.Dial("unix", path)`: if it succeeds, refuse to start (`ErrAlreadyRunning`); only unlink on `ECONNREFUSED`.
  - Use platform build tags (`_linux.go` / `_darwin.go`) so peer-credential extraction compiles and passes cleanly on both Linux and macOS.
  - Write tests in `t.TempDir()` verifying: `0600` socket file permissions, live-daemon collision protection, stale-socket recovery, and verified caller UID matching `os.Getuid()`.

---

### 3. Process Supervisor & Graceful Signal Forwarder
- **Level:** Basic
- **Target Concept:** `os/exec` subprocess management, OS process groups (`SysProcAttr.Setpgid`), signal forwarding, and `SIGTERM` → `SIGKILL` escalation
- **Sub-class from TOC:** Container runtimes and sandboxing wrappers
- **Problem Statement:**
  Killing only a parent shell or wrapper process leaves orphaned grandchildren holding ports open. Build a process supervisor `procguard` that launches a target command in its own process group (`Setpgid: true`), streams stdout/stderr safely with a prefix, forwards `SIGINT`/`SIGTERM` to the **entire process group** (`syscall.Kill(-pgid, sig)`), and escalates to `SIGKILL` if the group does not exit within `gracePeriod`. Optionally restart crashed children up to `maxRestarts` with exponential backoff.
- **Key Constraints & Acceptance Criteria:**
  - Never call `cmd.Wait()` concurrently with reading stdout/stderr pipes before they finish draining (respect `os/exec` pipe ordering).
  - Handle the race where a child already exited before `Kill(-pgid, ...)` is called (`ESRCH` must not panic or mask the real exit status).
  - Write an integration test using Go's `TestHelperProcess` pattern (`exec.Command(os.Args[0], "-test.run=TestHelperProcess")`) spawning a sub-child that ignores `SIGTERM` and proving `procguard` kills the entire group on grace-period expiry.

---

### 4. Memory-Mapped (`mmap`) Fixed-Record Binary Reader
- **Level:** Basic
- **Target Concept:** Virtual memory mapping (`golang.org/x/sys/unix.Mmap` / `Munmap`), zero-copy `encoding/binary` parsing, and safe slice lifetime management
- **Sub-class from TOC:** Direct access to OS syscalls (`golang.org/x/sys`)
- **Problem Statement:**
  High-speed proxies and geo-IP/routing tables often map read-only binary lookup databases directly into virtual memory so OS page cache handles paging without Go GC scanning gigabytes of heap objects. Build `mmapidx`, a writer + reader for a sorted binary file containing a 16-byte header (`magic`, `version`, `recordCount`) followed by fixed-size 24-byte records (`key uint64`, `value uint64`, `flags uint32`, `reserved uint32`). The reader maps the file read-only (`PROT_READ`, `MAP_SHARED`) and performs `O(log N)` binary search directly over the mapped byte slice.
- **Key Constraints & Acceptance Criteria:**
  - Validate file size against `headerSize + recordCount*recordSize` before indexing any offset—reject truncated or corrupt files with a clear error instead of panicking with out-of-bounds slices.
  - Guarantee `Munmap` is called exactly once on `Close()` (and reject lookups after `Close()` with `ErrClosed`), copying out returned values rather than leaking slices backed by unmapped memory.
  - Write tests covering: empty index (`0` records), `10,000`-record binary search lookups (hits + misses), corrupt header/truncated file rejection, and `Close()` safety.

---

### 5. Advisory File Lock (`flock`) & Atomic Lockfile Guard
- **Level:** Basic
- **Target Concept:** Non-blocking OS advisory locking (`unix.Flock` with `LOCK_EX | LOCK_NB`), inode identity verification (`Stat_t`), and singleton daemon protection
- **Sub-class from TOC:** User-space systems programming / OS coordination
- **Problem Statement:**
  Writing a PID file with `O_CREATE | O_EXCL` breaks when a process crashes (`SIGKILL`) and leaves the file behind; OS `flock(2)` locks are automatically released by the kernel when the process dies or closes the file descriptor. Build a `FileLock` primitive (`TryLock() error`, `Unlock() error`, `HolderPID() (int, error)`) using `unix.Flock`, writing the owning PID atomically, and checking `(dev, ino)` equality so an external unlink cannot trick two processes into thinking they hold the same lock.
- **Key Constraints & Acceptance Criteria:**
  - Keep the locked `*os.File` open for the entire lifetime of the lock—closing it drops the kernel lock!
  - Return a sentinel `ErrLockHeld` when `LOCK_NB` fails with `unix.EWOULDBLOCK` / `EAGAIN`, and handle `EINTR` safely.
  - Write tests spawning a helper subprocess that holds the lock, verifying the parent gets `ErrLockHeld`, killing the child abruptly, and proving the parent immediately acquires the lock on retry.

---

## Tier 2: Layer-4 Proxies, Load Balancers & Packet Forwarders

### 6. Bidirectional TCP Port Forwarder with Half-Close (`CloseWrite`)
- **Level:** Basic → Intermediate
- **Target Concept:** Full-duplex TCP socket relaying, half-close `FIN` propagation (`CloseWrite()`), and idle-connection deadlines
- **Sub-class from TOC:** Reverse proxies, API gateways, and packet forwarders
- **Problem Statement:**
  A naive TCP proxy that calls `conn.Close()` as soon as `io.Copy(upstream, client)` returns `EOF` breaks protocols where the client sends a request, closes its write half (`FIN`), and still waits to read the server's response. Build a clean L4 TCP proxy `tcprelay` that accepts client connections, dials the target backend with a `DialTimeout`, copies bytes in both directions concurrently, propagates half-closes via `CloseWrite()` (when underlying connections support it), and enforces configurable idle read/write deadlines.
- **Key Constraints & Acceptance Criteria:**
  - Wait for **both** copy directions to finish before returning from the connection handler (`WaitGroup` or buffered error channel of size 2) so no goroutine leaks outlive the session.
  - Support graceful server shutdown: stop accepting new connections, cancel/close active relayed connections cleanly when shutdown deadline hits.
  - Write a dedicated half-close test where the client writes `"GET /slow"`, calls `clientConn.(*net.TCPConn).CloseWrite()`, and verifies it still receives the full delayed server response before seeing `io.EOF`.

---

### 7. UDP Packet Forwarder with NAT Session Table & Idle Eviction
- **Level:** Basic → Intermediate
- **Target Concept:** Connectionless UDP multiplexing (`net.PacketConn`), per-client ephemeral upstream socket mapping, and TTL-based session garbage collection
- **Sub-class from TOC:** Packet forwarders / VPN & tunneling tools
- **Problem Statement:**
  Unlike TCP, UDP has no `Accept()`—every client datagram arrives on the same listening `net.PacketConn`. Build a UDP proxy `udpproxy` that maintains a concurrency-safe NAT session table keyed by `clientAddr.String()`. For each new client address, dial a dedicated connected upstream `*net.UDPConn`, start a return-path reader goroutine that forwards backend replies back to that exact `clientAddr`, refresh a `lastSeen` timestamp on traffic in either direction, and reap idle sessions after `idleTTL`.
- **Key Constraints & Acceptance Criteria:**
  - Cap `maxSessions` (evicting the oldest or rejecting new clients when full) and size datagram read buffers cleanly (e.g., `64 KB` max UDP payload or configurable MTU) using `sync.Pool` to avoid per-packet heap churn.
  - Ensure closing an expired upstream `*net.UDPConn` unblocks its reader goroutine cleanly without panicking on a closed socket or leaking goroutines.
  - Write tests with 3 concurrent mock UDP clients talking to an echo/reverse-transform UDP server, proving zero cross-client packet mixing and automatic session reaping after `idleTTL`.

---

### 8. Layer-4 TCP Load Balancer with Active Health Checks & Least-Connections
- **Level:** Basic → Intermediate
- **Target Concept:** Lock-minimal backend selection (Round-Robin via `atomic.Uint64`, Least-Connections via `atomic.Int64` active counters) and active dial-probe state transitions
- **Sub-class from TOC:** Reverse proxies, API gateways, and load balancers
- **Problem Statement:**
  Build a TCP load balancer `l4lb` sitting in front of multiple backend endpoints. Support two pluggable `Balancer` policies—**Round-Robin** and **Least-Connections**—and run an active background health prober that dials each backend periodically. Mark a backend unhealthy after `unhealthyThreshold` consecutive probe failures (removing it from rotation immediately) and healthy again after `healthyThreshold` consecutive successes.
- **Key Constraints & Acceptance Criteria:**
  - Decrement a backend's active-connection counter reliably (`defer` / `atomic.Add`) even when connections fail mid-relay, and return a clear `ErrNoHealthyBackends` (closing client connection cleanly) when all backends are down.
  - Avoid holding a global mutex across TCP `Dial` or full connection lifetimes.
  - Write tests verifying: even Round-Robin distribution, Least-Connections routing around a deliberately slow/long-lived backend, and live failover + recovery when one of three test TCP backends is closed and restarted.

---

### 9. Token-Bucket Bandwidth Shaper (`net.Conn` / Proxy Stream Throttler)
- **Level:** Basic → Intermediate
- **Target Concept:** Byte-level token bucket rate limiting on `io.Reader`/`io.Writer`, burst capacity vs. sustained rate, and context-aware sleep cancellation
- **Sub-class from TOC:** Sidecar proxies / Traffic shaping
- **Problem Statement:**
  Proxies and sidecars protect shared links by shaping per-connection or global bandwidth. Implement a `Limiter` (`WaitN(ctx context.Context, n int) error`) and a `ThrottledConn` wrapping `net.Conn` with independent `readBytesPerSec` and `writeBytesPerSec` limits (plus configurable burst). Large `Write(p)` calls exceeding the burst size must be chunked into smaller slices rather than failing or blowing past the rate limit.
- **Key Constraints & Acceptance Criteria:**
  - Never hold a mutex while sleeping for tokens—reserve tokens (computing `waitDuration`) under the lock, release the lock, then `select` on `time.NewTimer(wait)` and `ctx.Done()`.
  - Inject a controllable clock or `sleep` hook for deterministic unit tests alongside a real-time loopback TCP integration test.
  - Write tests verifying: burst bytes transfer immediately, sustained 128 KB transfer at 64 KB/s takes ~1.5–2s (within tolerance), and closing the `Conn` (canceling its internal context) aborts a blocked `Write` immediately.

---

### 10. PROXY Protocol v1 Header Injector & Parser
- **Level:** Basic → Intermediate
- **Target Concept:** Preserving L4 client identity across TCP proxies (HAProxy PROXY protocol v1), `bufio.Reader` peeking without byte loss, and trusted-proxy CIDR enforcement
- **Sub-class from TOC:** Reverse proxies, load balancers, and sidecar proxies
- **Problem Statement:**
  Behind an L4 TCP load balancer, backends see the proxy's IP in `conn.RemoteAddr()` instead of the true client IP. Implement both sides of **PROXY Protocol v1**:
  1. **Sender:** Immediately after dialing upstream, write `PROXY TCP4 <srcIP> <dstIP> <srcPort> <dstPort>\r\n` (or `TCP6` / `UNKNOWN`) before forwarding client bytes.
  2. **Receiver (`ProxyListener`):** Wrap a `net.Listener`, read only up to the first `\r\n` (max 107 bytes per spec!) with a strict `headerTimeout`, parse and validate the header, return a `net.Conn` whose `RemoteAddr()` returns the spoof-checked client `*net.TCPAddr` and whose `Read()` drains any buffered post-header bytes seamlessly.
- **Key Constraints & Acceptance Criteria:**
  - Reject headers longer than 107 bytes, missing `\r\n`, or malformed IPs/ports without hanging—and only trust PROXY headers if the immediate peer IP belongs to a configured `trustedProxies` `[]netip.Prefix`.
  - Wrap `bufio.Reader` inside the returned `net.Conn` so bytes read ahead by `bufio` after `\r\n` (e.g., pipelined HTTP or TLS `ClientHello`) are **never** lost!
  - Write tests covering: IPv4, IPv6, pipelined payload arriving in the same packet as the `PROXY` line, oversized/malformed header rejection, and untrusted peer rejection.

---

## Tier 3: Layer-7 Reverse Proxies, API Gateways & TLS

### 11. Custom `httputil.ReverseProxy` with Host/Prefix Routing & Streaming Hygiene
- **Level:** Intermediate
- **Target Concept:** `httputil.ReverseProxy` `Rewrite` hook, RFC hop-by-hop header stripping, `X-Forwarded-*` trust boundaries, and `FlushInterval` for streaming responses
- **Sub-class from TOC:** Reverse proxies, API gateways, and load balancers (Traefik, Caddy)
- **Problem Statement:**
  Build a configurable HTTP reverse proxy gateway `apigw` that routes incoming requests by `(Host, PathPrefix)` to backend upstreams, optionally stripping the matched path prefix, injecting `X-Request-ID`, and setting `X-Forwarded-For` / `X-Forwarded-Proto` / `X-Forwarded-Host` cleanly via `ProxyRequest.SetXForwarded()`. Configure custom `http.Transport` timeouts (`DialContext`, `ResponseHeaderTimeout`, `IdleConnTimeout`), stream SSE/chunked responses without buffering (`FlushInterval: -1` for `text/event-stream`), and return structured JSON `502`/`504` errors via `ErrorHandler`.
- **Key Constraints & Acceptance Criteria:**
  - Use the modern `ReverseProxy.Rewrite` callback (not deprecated `Director`) so untrusted client `X-Forwarded-*` headers aren't blindly appended when coming from an untrusted edge.
  - Strip hop-by-hop headers (`Connection`, `Keep-Alive`, `Proxy-Authenticate`, `TE`, `Trailer`, `Transfer-Encoding`, `Upgrade`) cleanly and verify `404` JSON response when no route matches.
  - Write `httptest.NewServer` integration tests covering: prefix stripping, longest-prefix route precedence, SSE streaming chunks arriving immediately without waiting for upstream EOF, and `502`/`504` gateway error responses.

---

### 12. Resilient Gateway Transport: Circuit Breaker & Safe Retries
- **Level:** Intermediate
- **Target Concept:** Composable `http.RoundTripper` middleware, 3-state Circuit Breaker (`Closed` / `Open` / `Half-Open`), and idempotency-safe retry policies
- **Sub-class from TOC:** Reverse proxies, API gateways, and service meshes
- **Problem Statement:**
  When one upstream microservice stalls or crashes, a naive gateway exhausts its connection pool retrying every request. Implement a `ResilientTransport` (`http.RoundTripper`) wrapping a base `http.RoundTripper` with:
  1. **Per-upstream Circuit Breaker:** trips from `Closed` to `Open` after `N` consecutive `5xx`/network errors, fast-fails with a sentinel error (`503 Service Unavailable`) for `openCooldown`, then permits `maxHalfOpenProbes` trial requests before closing or re-opening.
  2. **Safe Retry Policy:** retries up to `maxRetries` with jittered backoff **only** for idempotent methods (`GET`, `HEAD`, `OPTIONS`, `PUT`, `DELETE` when configured) on dial/reset errors or `502`/`503`/`504`—never retrying non-idempotent `POST` requests after bytes may have reached upstream.
- **Key Constraints & Acceptance Criteria:**
  - Close discarded `resp.Body` on every retried `5xx` response before issuing the next attempt so upstream TCP connections are returned to the pool instead of leaked!
  - Respect `req.Context()` during retry backoff and permit only controlled concurrent probes in `Half-Open` state (avoiding a thundering herd when cooldown expires).
  - Write deterministic unit tests with a fake clock and scripted `RoundTripper` verifying state transitions (`Closed -> Open -> Half-Open -> Closed` and `Half-Open -> Open`), zero `POST` retries, and context cancellation mid-backoff.

---

### 13. Zero-Downtime Dynamic Route Reload & Graceful Server Drain
- **Level:** Intermediate
- **Target Concept:** Lock-free config swapping (`atomic.Pointer[RouteTable]`), transactional config validation/rollback, and two-phase graceful `http.Server.Shutdown`
- **Sub-class from TOC:** Reverse proxies, API gateways (Caddy/Traefik-style live reload)
- **Problem Statement:**
  Production gateways must apply route updates without dropping active connections or blocking hot-path requests behind a config mutex. Build a gateway controller whose active immutable `*RouteTable` is stored in `atomic.Pointer[RouteTable]`. Expose a `Reload(rawConfig []byte) error` method (wired to `SIGHUP` or an admin endpoint) that parses, compiles regex/prefix matchers, validates upstream URLs, and swaps the pointer atomically **only** if valid—keeping the previous `RouteTable` untouched on error. Pair this with graceful shutdown (`srv.Shutdown(drainCtx)`).
- **Key Constraints & Acceptance Criteria:**
  - Treat `*RouteTable` as strictly immutable once published so concurrent readers never mutate slices/maps or take locks.
  - Ensure `Shutdown` stops accepting new requests immediately while letting an in-flight `200ms` upstream response complete with `200 OK`, and forcefully closes remaining connections if `drainTimeout` expires.
  - Write `-race` tests hammering `ServeHTTP` from 50 goroutines while calling `Reload()` 20 times (mixing valid and invalid configs) plus a graceful-drain test with an in-flight slow handler.

---

### 14. mTLS Edge Termination & Verified Client-Identity Header Proxy
- **Level:** Intermediate
- **Target Concept:** Mutual TLS (`crypto/tls`), custom CA verification (`ClientCAs`, `VerifyPeerCertificate`), live certificate rotation (`GetCertificate`), and anti-spoofing identity header injection
- **Sub-class from TOC:** Service meshes, sidecar proxies, and security-sensitive network edges
- **Problem Statement:**
  Sidecars and zero-trust gateways terminate mutual TLS (mTLS) at the edge and pass authenticated caller identity downstream over trusted internal links. Build an mTLS reverse proxy server that requires valid client certificates signed by a dedicated CA, extracts the verified `CommonName` and `URIs` (SPIFFE-style SANs, e.g., `spiffe://cluster.local/ns/prod/sa/api`) from `r.TLS.VerifiedChains[0][0]`, **deletes** any client-supplied `X-Client-Cert-*` headers first, injects verified identity headers for the upstream, and supports zero-downtime server certificate rotation via `tls.Config.GetCertificate`.
- **Key Constraints & Acceptance Criteria:**
  - Generate ephemeral test CAs, server certs, and client certs programmatically in Go tests using `crypto/ecdsa` + `crypto/x509` (no checked-in `.pem` blobs that expire!).
  - Test both valid mTLS connections and failure cases: missing client cert, cert signed by an untrusted CA, expired client cert, and a client attempting to spoof `X-Client-Subject: admin`.
  - Verify live cert rotation by swapping the server certificate in memory and asserting a new TLS handshake observes the updated certificate serial number.

---

### 15. WebSocket & HTTP/1.1 `Upgrade` Tunneling Proxy
- **Level:** Intermediate
- **Target Concept:** `http.Hijacker` connection hijacking, `101 Switching Protocols` handshake forwarding, and lifecycle tracking of upgraded full-duplex tunnels
- **Sub-class from TOC:** Reverse proxies and API gateways
- **Problem Statement:**
  Standard `http.Handler` abstractions end once headers and body complete, whereas WebSockets and `CONNECT`/`Upgrade` protocols take over the raw TCP connection. Build a reverse proxy handler (without external WebSocket libraries) that inspects `Connection` + `Upgrade` headers, opens a raw TCP/TLS connection to the upstream server, writes the rewritten HTTP upgrade request, reads and forwards the upstream `101 Switching Protocols` response (rejecting non-101 statuses cleanly), hijacks the client's `net.Conn` via `http.Hijacker`, and relays full-duplex bytes while tracking active upgraded tunnels in a registry for clean shutdown.
- **Key Constraints & Acceptance Criteria:**
  - Drain any buffered bytes from `hijacker.Hijack()`'s `*bufio.ReadWriter` (`brw.Reader.Buffered()`) before raw `io.Copy` so early WebSocket frames sent immediately by the client aren't dropped!
  - Support both plain HTTP/WS upgrades and regular non-upgrade HTTP requests through the same gateway entry point.
  - Write an end-to-end test with a minimal RFC 6455 or raw `101` echo backend verifying bidirectional message exchange after upgrade, clean teardown when either side disconnects, and active-tunnel count returning to `0`.

---

## Tier 4: DNS, Tunneling Protocols, Sandboxing & Diagnostics

### 16. Wire-Format Caching DNS Forwarder (UDP + TCP Fallback)
- **Level:** Intermediate
- **Target Concept:** RFC 1035 binary DNS packet parsing/serialization (`encoding/binary`), DNS name label compression (`0xC0` pointers), UDP truncation (`TC`) → TCP fallback, and TTL-decrementing cache
- **Sub-class from TOC:** DNS servers (e.g., CoreDNS)
- **Problem Statement:**
  Build a lightweight forwarding DNS server `minidns` using only the Go standard library (`net`, `encoding/binary`). Decode incoming DNS queries (`Header` 12 bytes + `Question` QNAME/QTYPE/QCLASS), serve hits from a concurrency-safe TTL cache (rewriting the 2-byte Transaction ID and adjusting answer TTLs based on elapsed time), forward misses to a configurable upstream DNS server over UDP, and automatically retry over TCP (2-byte big-endian length prefix) if the upstream UDP response sets the `TC` (truncated) bit.
- **Key Constraints & Acceptance Criteria:**
  - Implement pointer-aware DNS label decoding (`0xC0` compression offsets) with a cycle/jump-count guard so a malformed packet with a self-referential pointer cannot trigger an infinite loop or stack overflow!
  - Never cache `SERVFAIL` / `FORMERR` errors indefinitely (only cache valid answers or short-TTL `NXDOMAIN` if SOA present).
  - Write unit tests with real wire-format byte fixtures (compressed labels, cyclic pointer rejection) plus an integration test against a mock upstream DNS server testing cache hit, TTL expiry, and `TC=1` UDP-to-TCP fallback.

---

### 17. SOCKS5 Proxy Server (`RFC 1928` / `RFC 1929` Auth + `CONNECT`)
- **Level:** Intermediate
- **Target Concept:** Binary protocol state machine (`RFC 1928` SOCKS5), length-prefixed address parsing (`IPv4`, `Domain`, `IPv6`), and protocol error-code mapping
- **Sub-class from TOC:** Tunneling tools and sidecar proxies
- **Problem Statement:**
  Implement a compliant SOCKS5 TCP proxy `socks5d` supporting:
  1. **Method Negotiation (`VER=0x05`):** No Authentication (`0x00`) and Username/Password (`0x02` per `RFC 1929`), rejecting clients offering no acceptable method with `0xFF`.
  2. **Request Handling (`CMD=0x01 CONNECT`):** Parse `ATYP` (`0x01` IPv4, `0x03` Domain length-prefixed, `0x04` IPv6) + big-endian `uint16` port, dial the target with a timeout, reply with the bound local address and exact SOCKS5 status byte (`0x00` success, `0x05` connection refused, `0x07` command not supported), then bridge bidirectional TCP streams.
- **Key Constraints & Acceptance Criteria:**
  - Enforce a strict handshake deadline (e.g., `5s`) before switching to relay mode so slow-loris clients cannot stall acceptor goroutines indefinitely.
  - Use `io.ReadFull` for all fixed-size binary reads—never assume a single `conn.Read()` returns the whole SOCKS5 header.
  - Write tests using `testing/iotest.OneByteReader`-style fragmented writes, testing `NoAuth`, valid/invalid `UserPass` auth, `Domain` + `IPv4` + `IPv6` targets, unsupported `UDP ASSOCIATE` (`0x07` reply), and closed-port `0x05` mapping.

---

### 18. Multiplexed Stream-Over-TCP Tunnel (`yamux`-Style Framing)
- **Level:** Intermediate
- **Target Concept:** Connection multiplexing over a single carrier socket, binary frame framing (`StreamID`, `Type`, `Length`), serialized frame writing, and per-stream bounded queues
- **Sub-class from TOC:** VPN/tunneling tools (e.g., Tailscale) and service meshes
- **Problem Statement:**
  Tunneling tools open one persistent TCP/TLS connection across NATs and multiplex dozens of independent virtual streams over it. Build a `Mux` session (`OpenStream() (net.Conn, error)`, `AcceptStream() (net.Conn, error)`) over any underlying `net.Conn`. Define a compact 9-byte binary frame header (`Type uint8` [`SYN`, `DATA`, `FIN`, `RST`], `StreamID uint32`, `Length uint32`). One dedicated `readLoop` demultiplexes incoming frames to per-stream ring/channel buffers while one `writeLoop` serializes outbound frames onto the carrier socket.
- **Key Constraints & Acceptance Criteria:**
  - Prevent head-of-line deadlock: if one virtual stream's receiver stops reading, apply per-stream backpressure or send `RST` after a timeout without blocking `readLoop` from delivering frames to *other* active streams!
  - Use odd `StreamID`s for client-initiated streams and even `StreamID`s for server-initiated streams so both peers can open streams concurrently without ID collisions.
  - Write `-race` tests transferring concurrent payloads across 10 simultaneous virtual streams (one intentionally slow/stalled), verifying interleaved bytes arrive uncorrupted and closing one stream leaves the remaining 9 healthy.

---

### 19. User-Space Process Sandbox Runner (`rlimit`, Env Scrubbing & Output Cap)
- **Level:** Intermediate
- **Target Concept:** Defensive process execution—scrubbed environment, OS resource limits (`RLIMIT_NOFILE`, `RLIMIT_CPU` / `unix.Setrlimit`), working-dir confinement, bounded output capture, and `syscall.Rusage` reporting
- **Sub-class from TOC:** Container runtimes and sandboxing wrappers
- **Problem Statement:**
  Build a safe subprocess runner `sandboxrun` for executing untrusted plugins or build steps with strict guardrails:
  1. **Isolation:** Empty/allowlisted `Env` (never inherit host secrets!), restricted `Dir`, and `Setpgid: true` process-group cleanup on timeout.
  2. **Resource Caps:** Apply `RLIMIT_NOFILE` and `RLIMIT_CPU` (in a child-side hook or helper wrapper so you never lower the *parent* Go process's own rlimits!), cap captured stdout+stderr at `maxOutputBytes` (truncating cleanly with a `Truncated: true` flag rather than OOMing), and enforce a wall-clock timeout.
  3. **Metrics:** Extract user/system CPU time and peak RSS from `cmd.ProcessState.SysUsage().(*syscall.Rusage)` into a structured `ExecReport`.
- **Key Constraints & Acceptance Criteria:**
  - **Crucial OS rule:** Never call `unix.Setrlimit` in the parent Go process before `exec` without restoring, as it affects the whole parent process—apply limits in a re-exec wrapper stage before `syscall.Exec` (or platform-appropriate hook) and handle macOS vs. Linux `Rusage.Maxrss` unit differences (`bytes` on Darwin vs `kilobytes` on Linux!).
  - Write tests verifying: host secret env vars are invisible to child, a `10 MB` stdout spammer is capped cleanly at `maxOutputBytes`, an infinite CPU loop is terminated by wall-clock/CPU limit, and `ExecReport` reports valid exit code and resource usage.

---

### 20. Proxy Bottleneck & Leak Diagnostics Lab (`pprof`, `runtime/trace`, FD Tracking)
- **Level:** Intermediate
- **Target Concept:** Diagnosing goroutine leaks, file descriptor leaks, and hot-path buffer allocations using `net/http/pprof`, `runtime/trace`, `sync.Pool`, and instrumented `net.Listener`/`Conn` tracking
- **Sub-class from TOC:** Built-in profiling and tracing (`pprof`, `runtime/trace`) for diagnosing bottlenecks in production
- **Problem Statement:**
  Start by intentionally writing (or scaffolding) a flawed HTTP+TCP proxy `leakyproxy` containing **three realistic production bugs**:
  1. **FD / Upstream Conn Leak:** On client disconnect or `5xx` retry, upstream `resp.Body` or dialed `net.Conn` is not closed.
  2. **Goroutine Leak:** A per-connection helper goroutine blocks forever sending to an unbuffered `errCh` after the caller timed out.
  3. **Heap Thrash:** Every relayed connection allocates a fresh `64 KB` `[]byte` buffer instead of borrowing from a `sync.Pool`.
  Write a diagnostic test & benchmark harness exposing `net/http/pprof` + custom open-FD/active-conn counters, capture before-and-after CPU/heap profiles (`go tool pprof`) and execution traces (`runtime/trace`), fix all three defects, and prove stability under load.
- **Key Constraints & Acceptance Criteria:**
  - Instrument a `TrackingDialer` / `TrackingListener` in tests to assert `activeDialedConns == 0` and `runtime.NumGoroutine()` returns to baseline after 500 normal + canceled + failing proxy requests.
  - Eliminate the `64 KB` per-connection allocation using `sync.Pool` (zeroing/resetting slices before `Put` and never holding pooled buffers after `Close`).
  - Document the exact `go test -bench . -benchmem -memprofile` / `go tool pprof -top` findings (before vs. after allocs/op and B/op) in your module's `README.md` or test comments.

---

## Suggested Practice Workflow

For each problem:
1. **Scaffold:** Create a standalone module (e.g., `06-tcprelay/`) with clean interfaces (`net.Conn`, `net.Listener`, `http.RoundTripper`) and `_test.go` files.
2. **Test Failure & Edge Paths First:** Exercise half-close `EOF`, client mid-handshake disconnects, slow/stalled upstreams, malformed wire bytes, and `SIGTERM`/context cancellation—not just the happy path.
3. **Verify Race Safety, Leaks & Allocations:**
   ```bash
   go test -v -race ./...
   go test -bench . -benchmem ./...
   ```
