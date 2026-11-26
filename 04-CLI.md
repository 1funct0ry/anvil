# 04 — CLI Tools and Developer Tooling Practice Problems

A curated set of **20 day-sized practice problems** for basic-to-intermediate Go programmers, mapped directly to **Section 4: CLI Tools and Developer Tooling** in [TOC.md](./TOC.md).

Each problem is designed to:
- Be **solvable in a single day** (~2–6 hours including tests).
- Target **one specific CLI, filesystem, AST/tooling, or developer-experience concept**.
- Build practical engineering fluency with Go's standard library (`flag`, `os/exec`, `os/signal`, `io`, `bufio`, `text/tabwriter`, `embed`, `go/ast`, `go/parser`, `go/format`, `go/types`), Cobra/Bubbletea ergonomics, cross-compilation, and testable CLI architecture.

> [!TIP]
> **Golden Rule for Every Problem:** Never call `os.Exit` or read `os.Stdin`/`os.Args` directly inside your business logic. Keep `main()` as a thin 5-line wrapper around `run(ctx context.Context, args []string, stdin io.Reader, stdout, stderr io.Writer) int` so every flag, pipe, error message, and exit code is 100% unit-testable in-memory!

---

## Progression Overview

| Tier | Focus Area | Problems | Level |
|---|---|---|---|
| **Tier 1** | CLI Ergonomics, Flags, Streams & Cross-Platform Files | #1 – #5 | Basic |
| **Tier 2** | Process Execution, File Watching & Task Runners | #6 – #10 | Basic → Intermediate |
| **Tier 3** | AST Parsing, Linters, Formatters & Code Generators | #11 – #15 | Intermediate |
| **Tier 4** | TUIs, Local Dev Environments & Production CLI Polish | #16 – #20 | Intermediate |

---

## Tier 1: CLI Ergonomics, Flags, Streams & Cross-Platform Files

### 1. Unix-Style Pipe-Friendly `grep`-Lite Filter
- **Level:** Basic
- **Target Concept:** Standard streams (`stdin`/`stdout`/`stderr`), Unix exit code conventions (`0` match, `1` no match, `2` error), and streaming `bufio.Scanner` I/O
- **Sub-class from TOC:** Cloud and infrastructure CLIs
- **Problem Statement:**
  Build a fast CLI tool `ggrep` supporting `-i` (case-insensitive), `-n` (line numbers), `-v` (invert match), and `-c` (count only). Accept a pattern followed by zero or more file paths; when no files are given (or `-` is passed), stream directly from `stdin` so it composes cleanly in shell pipelines (`cat app.log | ggrep -in error`).
- **Key Constraints & Acceptance Criteria:**
  - Stream files line-by-line without reading entire files into memory (`bufio.Scanner` with an explicit `Buffer` cap larger than 64 KB for long log lines).
  - Return exit code `0` if at least one line matched, `1` if zero lines matched, and `2` (writing diagnostics to `stderr`, never `stdout`) on bad flags or unreadable files.
  - Write unit tests passing `bytes.Buffer` / `strings.Reader` as `stdin`/`stdout`/`stderr` and `t.TempDir()` fixtures for multi-file runs.

---

### 2. Layered Config & Subcommand CLI (`Flag > Env > Config > Default`)
- **Level:** Basic
- **Target Concept:** Multi-source configuration precedence (`CLI flags` > `environment variables` > `config file` > `defaults`) and subcommand routing
- **Sub-class from TOC:** Cloud and infrastructure CLIs
- **Problem Statement:**
  Build a small project-metadata CLI (`projctl init`, `projctl status`, `projctl config show`) using `cobra` + `viper` (or standard `flag.FlagSet` per subcommand + JSON/YAML config). Support `--config`, `--format`, and `--timeout` flags that override `PROJCTL_*` environment variables, which in turn override `.projctl.yaml`, which override built-in defaults.
- **Key Constraints & Acceptance Criteria:**
  - `projctl config show` must print each active setting alongside its resolved **source** (`default`, `file`, `env`, or `flag`) so users can debug configuration precedence.
  - Validate invalid flag values (e.g., negative timeout) early and return a clear usage error before executing any command side effects.
  - Write tests verifying all 4 precedence layers in isolation using `t.Setenv`, temporary config files, and explicit CLI argument slices.

---

### 3. Multi-Format Output Renderer (`table`, `wide`, `json`, `tsv`)
- **Level:** Basic
- **Target Concept:** Aligned terminal formatting (`text/tabwriter`), structured JSON output (`-o json`), and TTY-aware color/header suppression
- **Sub-class from TOC:** Cloud and infrastructure CLIs (`kubectl`, `gh`)
- **Problem Statement:**
  Implement a reusable output formatter package and demo CLI (`svcctl list -o table|wide|json|tsv`) that renders a slice of service records (`Name`, `Status`, `Replicas`, `Age`, `Image`, `Node`). In `table` mode, align columns cleanly via `text/tabwriter` and omit extended columns shown only in `wide` mode; in `json` mode, emit deterministic JSON to `stdout`.
- **Key Constraints & Acceptance Criteria:**
  - Never mix progress banners or warnings into `stdout` when `-o json` is active—route human diagnostics exclusively to `stderr` so `svcctl list -o json | jq` always works.
  - Support `--no-headers` for `table`/`tsv` modes so output is easily scriptable with `awk` or `cut`.
  - Write golden-file or exact-string tests verifying column alignment, JSON schema validity, and `--no-headers` behavior.

---

### 4. Build-Info Version Injector, `embed` Assets & Cross-Compile Matrix
- **Level:** Basic
- **Target Concept:** Compile-time `-ldflags "-X ..."` version metadata, `runtime/debug.ReadBuildInfo`, and `//go:embed` static asset bundling
- **Sub-class from TOC:** Single static binary & trivial cross-compilation
- **Problem Statement:**
  Create a single-binary starter generator `bootgen` that embeds starter project templates (`Makefile`, `.gitignore`, `main.go.tmpl`) directly inside the binary using `//go:embed`, plus a `version` subcommand printing semantic version, Git commit SHA, build date, and `GOOS/GOARCH`. Pair it with a `Makefile` target that cross-compiles binaries for `linux/amd64`, `linux/arm64`, `darwin/arm64`, and `windows/amd64` with `checksums.txt`.
- **Key Constraints & Acceptance Criteria:**
  - Fall back gracefully to `debug.ReadBuildInfo()` (`vcs.revision`, `vcs.time`) when built with plain `go build` without `-ldflags`.
  - Use `CGO_ENABLED=0` in the cross-compilation target and verify all 4 platform artifacts compile cleanly (`file` / `sha256sum` checks).
  - Write tests using `embed.FS` (`fs.WalkDir`) verifying template extraction into `t.TempDir()` without overwriting existing files unless `--force` is passed.

---

### 5. Atomic File Replacer & Safe Backup Utility
- **Level:** Basic
- **Target Concept:** Crash-safe atomic file replacement (`os.CreateTemp` in target dir + `Sync` + `os.Rename`), permission preservation, and `--dry-run` diffs
- **Sub-class from TOC:** File watchers, sync utilities, and backup tools
- **Problem Statement:**
  Build a bulk search-and-replace developer tool `safesed --pattern <old> --replace <new> [--dry-run] [--backup] <dir>` that walks a directory tree (`filepath.WalkDir`), skips binary files and `.git`, previews unified line diffs in `--dry-run` mode, and writes modified files atomically (optionally saving `<file>.bak` first).
- **Key Constraints & Acceptance Criteria:**
  - Create the temporary file in the **same directory** as the destination file (`os.CreateTemp(filepath.Dir(path), ...)`), never in `/tmp`, so `os.Rename` stays an atomic same-filesystem rename rather than failing with `EXDEV`.
  - Preserve original file mode/permissions (`info.Mode()`) on the replaced file and clean up temp files on any write/sync error.
  - Write tests verifying: binary files (null-byte sniff) are untouched, `--dry-run` mutates zero bytes on disk, permissions remain intact, and `--backup` creates `.bak` snapshots only for modified files.

---

## Tier 2: Process Execution, File Watching & Task Runners

### 6. Signal-Aware Subprocess Runner with Live Stream Prefixing
- **Level:** Basic → Intermediate
- **Target Concept:** `os/exec.CommandContext`, `os/signal.NotifyContext`, graceful `SIGTERM` -> `SIGKILL` escalation, and line-buffered `stdout`/`stderr` streaming
- **Sub-class from TOC:** Build tools, task runners, and local dev environments
- **Problem Statement:**
  Build a command wrapper `runbox --timeout 5s -- <cmd> [args...]` that executes an arbitrary child command, streams its `stdout` and `stderr` lines in real time prefixed with `[stdout]` / `[stderr]` and elapsed timestamps, forwards `SIGINT`/`SIGTERM` cleanly to the child process, and propagates the child's exit code.
- **Key Constraints & Acceptance Criteria:**
  - Configure `cmd.Cancel` and `cmd.WaitDelay` (Go 1.20+) so a child that catches/ignores `SIGTERM` is forcefully killed after a grace period instead of hanging pipes open forever.
  - Synchronize concurrent `stdout` and `stderr` line writers with a `sync.Mutex` so lines from the two pipes never interleave mid-line.
  - Write tests invoking the test binary itself (`TestHelperProcess` pattern) to verify normal exit codes, non-zero exit codes, and timeout/cancellation termination without leaving orphan processes.

---

### 7. Debounced File Watcher & Auto-Rebuild Trigger
- **Level:** Basic → Intermediate
- **Target Concept:** Recursive filesystem change detection (`filepath.WalkDir` polling or `fsnotify`), ignore-glob filtering, and trailing-edge debounce timers
- **Sub-class from TOC:** File watchers, sync utilities, and backup tools
- **Problem Statement:**
  Implement `watchdo --dir <path> --ignore '*.log,.git' --debounce 200ms -- <cmd>` that monitors a directory tree for file creations, modifications, and deletions. When a burst of 10 rapid saves happens (e.g., an editor save + `gofmt`), coalesce them into a **single** command execution after the quiet window, cancelling any still-running previous build before starting the next.
- **Key Constraints & Acceptance Criteria:**
  - Implement a clean `Watcher` abstraction (pure Go stat/hash poller or `fsnotify` wrapper) and decouple the **debouncer** so tests can feed synthetic `FileEvent` streams without brittle OS filesystem delays.
  - Cancel the active command's `context.Context` and wait for it to exit before launching the new build so two builds never race on output binaries.
  - Write tests verifying: ignored globs never trigger runs, 20 burst events within the debounce window fire exactly 1 build, and a new change aborts an in-flight slow command.

---

### 8. DAG-Based Task Runner (`make`-Lite with Cycle Detection)
- **Level:** Intermediate
- **Target Concept:** Directed Acyclic Graph (DAG) topological sorting, cycle path reporting, and input/output mtime caching
- **Sub-class from TOC:** Build tools, task runners, and local dev environments
- **Problem Statement:**
  Build a lightweight task runner `taskgo` that reads a `Taskfile.json` (or `.yaml`) defining tasks with `deps []string`, `inputs []string`, `outputs []string`, and `run string`. Running `taskgo build` resolves transitive dependencies, detects dependency cycles, executes independent dependencies in parallel (up to `-j N`), and skips any task whose outputs are newer than all of its inputs.
- **Key Constraints & Acceptance Criteria:**
  - Report exact cycle chains on invalid graphs (e.g., `cycle detected: test -> build -> lint -> test`) instead of deadlocking or overflowing the stack.
  - Execute each shared dependency **at most once** per invocation even in diamond graphs (`A -> B, C` and `B, C -> D`).
  - Write tests covering: diamond DAG execution order, cycle detection error formatting, up-to-date target skipping, and invalidation when an input file's modtime advances.

---

### 9. Content-Addressed Incremental Backup & Snapshot CLI
- **Level:** Intermediate
- **Target Concept:** Content-addressed blob storage (`crypto/sha256`), fast stat-cache indexing, and snapshot manifest diffing/restoration
- **Sub-class from TOC:** File watchers, sync utilities, and backup tools
- **Problem Statement:**
  Build a miniature Borg/Restic-style backup CLI (`snapbak backup <src> <repo>`, `snapbak list <repo>`, `snapbak restore <snapshot-id> <dest>`, `snapbak diff <id1> <id2>`). Store unique file contents once under `<repo>/objects/<sha256-prefix>/<sha256>` and write immutable JSON manifests listing relative paths, modes, sizes, modtimes, and content hashes.
- **Key Constraints & Acceptance Criteria:**
  - Deduplicate identical files across directories and across snapshots (backing up unchanged files stores zero duplicate object blobs).
  - Verify SHA-256 integrity on `restore` and fail loudly on any corrupted object blob rather than silently restoring bad data.
  - Write tests in `t.TempDir()` verifying: deduplication byte counts, `diff` reporting added/modified/deleted paths between two snapshots, and faithful file + permission restoration.

---

### 10. Dynamic Shell Autocompletion & Docs Generator
- **Level:** Basic → Intermediate
- **Target Concept:** Programmatic shell completion (`bash`/`zsh`/`fish`), dynamic argument suggestions, and self-documenting CLI generation
- **Sub-class from TOC:** Cloud and infrastructure CLIs
- **Problem Statement:**
  Build a multi-command CLI `envctl` (e.g., managing local environment profiles `create`, `use`, `delete`, `list`) using `cobra` that provides:
  1. `envctl completion <bash|zsh|fish>` generating valid shell completion scripts.
  2. Dynamic `ValidArgsFunction` / flag completion that reads live profile names from disk when the user hits `<TAB>`.
  3. `envctl docs --dir ./docs` generating Markdown reference pages (or man pages) automatically from command metadata.
- **Key Constraints & Acceptance Criteria:**
  - Test dynamic completion programmatically via Cobra's `__complete` hidden command (`envctl __complete use ""`) to assert live profile suggestions and completion directives (`ShellCompDirectiveNoFileComp`).
  - Ensure `envctl docs` produces deterministic Markdown with zero timestamps or machine-specific paths so `git diff` stays clean in CI.
  - Write tests covering profile CRUD, dynamic `__complete` output filtering by prefix, and generated Markdown files.

---

## Tier 3: AST Parsing, Linters, Formatters & Code Generators

### 11. Custom Go AST Linter (`ctx`-First & Unchecked `Close` Detector)
- **Level:** Intermediate
- **Target Concept:** Parsing Go source trees with `go/token`, `go/parser`, and `go/ast.Inspect` to emit `file:line:col` lint diagnostics
- **Sub-class from TOC:** Linters, formatters, static analyzers, and code generators
- **Problem Statement:**
  Build a standalone CLI linter `golintlite [paths...]` that parses `.go` files (supporting `./...` package recursion while skipping `vendor` and `*_test.go` optionally) and flags two classic Go mistakes:
  1. Functions accepting a `context.Context` parameter anywhere other than the **first** parameter position.
  2. `defer <expr>.Close()` statements where the returned error is silently ignored on non-read-only types (configurable or flagged cleanly).
- **Key Constraints & Acceptance Criteria:**
  - Use `token.FileSet` (`fset.Position(node.Pos())`) to report exact `path:line:col: message` diagnostics sorted deterministically by file and line.
  - Support a `//nolint:<rule>` suppression comment on the offending line (or preceding line) via `ast.File.Comments`.
  - Write table-driven tests with synthetic Go snippets verifying true positives, zero false positives on compliant code, and `//nolint` suppression.

---

### 12. `go/analysis` Static Analyzer with `SuggestedFix` & `analysistest`
- **Level:** Intermediate
- **Target Concept:** Type-checked static analysis using `golang.org/x/tools/go/analysis`, `pass.TypesInfo`, and automated `SuggestedFix` patches
- **Sub-class from TOC:** Linters, formatters, static analyzers, and code generators
- **Problem Statement:**
  Build a production-grade static analyzer packaged via `singlechecker.Main` that uses full type information (`go/types`) to detect `time.After(...)` called inside a `for { select { ... } }` loop (a common Go timer-leak bug) or `fmt.Sprintf` with no format verbs. Emit both a diagnostic and a `SuggestedFix` (`analysis.TextEdit`) when applicable.
- **Key Constraints & Acceptance Criteria:**
  - Use `pass.TypesInfo` (not fragile identifier string matching!) to confirm the callee is genuinely `time.After` from package `"time"` even if imported under an alias (`t "time"`).
  - Test the analyzer with `analysistest.RunWithSuggestedFixes` (and `// want "..."` comments in `testdata/src/...`) plus `.golden` files.
  - Support `-fix` out of the box via `singlechecker.Main`.

---

### 13. Comment-Preserving AST Rewriter & Import Grouper
- **Level:** Intermediate
- **Target Concept:** Source-to-source Go AST transformation with `go/format.Node` and `ast.CommentMap` preservation
- **Sub-class from TOC:** Linters, formatters, static analyzers, and code generators
- **Problem Statement:**
  Build a formatting CLI `impfmt [-w] [-d] <paths...>` that rewrites Go source files so imports inside `import (...)` blocks are deterministically sorted and separated into 3 blank-line-delimited groups: (1) Go standard library, (2) third-party modules, and (3) current module imports (read from `go.mod`). Support `-d` (print unified diff, exit non-zero if unformatted) and `-w` (atomic write-back).
- **Key Constraints & Acceptance Criteria:**
  - Preserve inline/floating comments attached to import specs, build tags (`//go:build`), and package doc comments without dropping or misplacing them.
  - Format the final AST via `go/format.Node` so output is 100% `gofmt`-compliant.
  - Write tests checking idempotency (`impfmt(impfmt(src)) == impfmt(src)`), comment preservation, and `-d` diff exit status.

---

### 14. `//go:generate` Enum Stringer & JSON/Text Codec Generator
- **Level:** Intermediate
- **Target Concept:** Type-aware Go code generation (`golang.org/x/tools/go/packages` or `go/types` + `text/template` + `go/format.Source`)
- **Sub-class from TOC:** Linters, formatters, static analyzers, and code generators
- **Problem Statement:**
  Build a `//go:generate` CLI tool `enumgen -type <TypeName> [-json] [-sql]` that inspects a target Go package, locates the specified integer/string enum type and all `const` values of that type, and emits `<type>_enum.go` containing:
  - `String() string`
  - `Parse<Type>(s string) (<Type>, error)`
  - `MarshalText() ([]byte, error)` & `UnmarshalText([]byte) error` (making `encoding/json` work automatically!)
  - `<Type>Values() []<Type>`
- **Key Constraints & Acceptance Criteria:**
  - Include the canonical `// Code generated by enumgen; DO NOT EDIT.` header so linters and IDEs recognize generated code.
  - Run `format.Source` on the rendered template output before writing to disk; if formatting fails, surface the unformatted source and line error for easy debugging.
  - Write tests that run the generator on a fixture package, verify the generated Go code compiles and passes generated `String`/`UnmarshalText`/invalid-value tests.

---

### 15. JSON-Schema-to-Go Typed Struct Code Generator
- **Level:** Intermediate
- **Target Concept:** Recursive schema AST traversal, `$ref` resolution, topological ordering, and idiomatic Go struct synthesis
- **Sub-class from TOC:** Linters, formatters, static analyzers, and code generators
- **Problem Statement:**
  Create a CLI `schemagen --input schema.json --pkg models --out models.go` that reads a JSON Schema file (supporting `object`, `array`, `string`, `integer`, `number`, `boolean`, `enum`, `required`, `description`, and local `#/$defs/...` `$ref` pointers) and generates clean, documented Go structs with `json:"field,omitempty"` tags.
- **Key Constraints & Acceptance Criteria:**
  - Map optional primitive fields (not listed in `required`) to pointers (`*string`, `*int64`) or `omitempty` consistently, and convert `snake_case` JSON keys to `PascalCase` Go identifiers (handling acronyms like `ID`, `URL`, `HTTP`).
  - Detect cyclic `$ref` chains cleanly (pointer fields instead of infinite recursion) and emit deterministic output order (sort map keys before iterating!).
  - Write tests verifying valid Go compilation (`go/parser` + `go/types` check or `go test`) across nested objects, arrays, enums, and `$ref` cycles.

---

## Tier 4: TUIs, Local Dev Environments & Production CLI Polish

### 16. Interactive Terminal Log Explorer (`bubbletea` TUI)
- **Level:** Intermediate
- **Target Concept:** Elm-architecture TUI (`Init`/`Update`/`View`) with `charmbracelet/bubbletea`, keyboard focus modes, and terminal restoration
- **Sub-class from TOC:** Rich ecosystem (`bubbletea` TUIs)
- **Problem Statement:**
  Build a responsive terminal UI log viewer `loglens <file>` (or piped `stdin`) that renders structured JSON-lines logs in a scrollable viewport. Support `/` to enter live regex/substring filter mode, `j`/`k` or arrow keys to scroll, `Enter` to expand a selected log line's full JSON fields in a detail pane, `l` to cycle log-level filters (`ALL`/`WARN`/`ERROR`), and `q`/`Ctrl+C` to quit cleanly.
- **Key Constraints & Acceptance Criteria:**
  - Keep `Update` pure and side-effect-free (all I/O happens in `tea.Cmd`s), and guard viewport bounds on terminal `tea.WindowSizeMsg` resize events.
  - Handle non-JSON lines gracefully without crashing the TUI.
  - Write unit tests driving the `Model.Update(...)` state machine directly with synthetic `tea.KeyMsg` and `tea.WindowSizeMsg` values (no real PTY needed to test navigation, filtering, and selection!).

---

### 17. Multi-Service Local Dev Orchestrator (`Procfile` Runner)
- **Level:** Intermediate
- **Target Concept:** Concurrent process lifecycle supervision, port/health readiness checks, and coordinated process-group shutdown
- **Sub-class from TOC:** Build tools, task runners, and local dev environments
- **Problem Statement:**
  Build a `foreman`/`overmind`-style local dev runner `devup [-f Procfile]` that launches multiple local services (e.g., `api`, `worker`, `web`) concurrently, assigns each a distinct color-coded aligned log prefix (`[api   ]`, `[worker]`), loads `.env` variables, optionally polls TCP/HTTP readiness checks before reporting `ready`, and shuts down **all** running services cleanly when `Ctrl+C` is pressed or any critical service exits unexpectedly.
- **Key Constraints & Acceptance Criteria:**
  - Put each child in its own process group (`Setpgid: true` on Unix or platform-appropriate handling) so terminating a shell-wrapped command cleans up grandchild processes too.
  - Support `--no-color` and automatically disable ANSI color codes when `stdout` is not a terminal (`NO_COLOR` env var respected per `no-color.org`).
  - Write tests launching mock helper processes that verify `.env` injection, log multiplexing, readiness wait, and full cluster teardown when one process crashes.

---

### 18. Resumable Concurrent Downloader with TTY Progress Bars
- **Level:** Intermediate
- **Target Concept:** HTTP `Range` resumption, bounded worker-pool downloads, SHA-256 verification, and TTY-aware ANSI progress rendering
- **Sub-class from TOC:** Cloud and infrastructure CLIs
- **Problem Statement:**
  Build a CLI artifact fetcher `dlfetch [--concurrency 3] [--sha256 <hex>] <url...> --out <dir>` that downloads multiple files concurrently, displays live per-file progress bars (`[====>   ] 45% 12.4 MB/s`) updated via ANSI cursor escapes on interactive terminals, resumes partial `.part` files using `Range: bytes=<offset>-` when the server returns `206 Partial Content`, and verifies checksums before renaming `.part` to the final filename.
- **Key Constraints & Acceptance Criteria:**
  - Detect whether `stderr` is a TTY (`term.IsTerminal`): on TTYs render smooth multi-line progress at ~10 Hz; in CI/piped logs fall back to clean one-line milestone logs without ANSI garbage.
  - Handle servers that ignore `Range` (returning `200 OK` instead of `206`) by safely truncating and restarting from byte `0`.
  - Write tests using `httptest.NewServer` (`http.ServeContent`) simulating an interrupted transfer followed by a resumed `Range` fetch and checksum verification.

---

### 19. Staged-Diff Secret Scanner & Git Pre-Commit Hook
- **Level:** Intermediate
- **Target Concept:** Integrating with `git` via `os/exec`, unified-diff line parsing, Shannon entropy + regex secret detection, and exit-gate hooks
- **Sub-class from TOC:** Linters, formatters, static analyzers, and code generators
- **Problem Statement:**
  Build a fast pre-commit security CLI `keyguard` with two modes: `keyguard scan [--staged]` and `keyguard install-hook`. In `--staged` mode, run `git diff --cached -U0` (reading staged blob contents rather than unstaged working-tree edits!), scan only added (`+`) lines for high-entropy strings and known token prefixes (AWS keys, GitHub PATs, private key headers), and block commits with actionable `file:line` remediation hints unless marked `# keyguard:ignore`.
- **Key Constraints & Acceptance Criteria:**
  - Inspect **staged** index content (`git diff --cached`), not the working directory, so un-staged edits never trigger false positives or bypass checks.
  - Never print the raw leaked secret back to `stderr` in full—redact middle characters (`ghp_abcd...wxyz`) so CI logs don't re-leak credentials!
  - Write tests in `t.TempDir()` initializing a real `git init` repo (or mocking the git runner interface) verifying staged secret blocking, redaction, and `# keyguard:ignore` allowlisting.

---

### 20. `kubectl`-Style Plugin Dispatcher & Checksum-Verified Self-Updater
- **Level:** Intermediate
- **Target Concept:** `$PATH` plugin discovery & `os/exec` pass-through dispatch + atomic self-update with SHA-256 verification
- **Sub-class from TOC:** Cloud and infrastructure CLIs (`kubectl`, `gh`)
- **Problem Statement:**
  Build an extensible root CLI `anvilctl` with two advanced distribution features:
  1. **Plugin Discovery & Dispatch:** When invoked with an unknown subcommand `anvilctl foo bar --flag`, search `$PATH` for an executable named `anvilctl-foo`, and if found, execute it forwarding remaining args, environment, `stdin`/`stdout`/`stderr`, and exit code; list discovered plugins in `anvilctl plugin list`.
  2. **Self-Update:** `anvilctl self-update --manifest <url>` fetches a release JSON/checksums manifest, downloads the archive matching `runtime.GOOS`/`runtime.GOARCH`, verifies its SHA-256 signature/digest, and atomically replaces the running executable (`os.Executable()`).
- **Key Constraints & Acceptance Criteria:**
  - Guard against infinite recursion or shadowing built-in commands (built-in commands always take precedence over `anvilctl-<cmd>` plugins on `$PATH`), and skip non-executable files on Unix (`mode & 0111 != 0`).
  - Never overwrite the running binary if the downloaded checksum fails verification or archive extraction fails.
  - Write tests using a fake plugin script in `t.TempDir()` prepended to `PATH` and an `httptest.NewServer` serving mock release binaries + checksums to test both successful atomic self-update and checksum-mismatch rejection.

---

## Suggested Practice Workflow

For each problem:
1. **Scaffold:** Create a standalone module (e.g., `01-ggrep/`) with `main.go`, `internal/` packages, and `_test.go` files.
2. **Design the Boundary First:** Keep `main()` minimal and route all CLI execution through an injectable `run(ctx, args, stdin, stdout, stderr) int` function so you can test flags, streams, and exit codes without spawning subprocesses for every test case.
3. **Verify Cross-Platform & Race Safety:**
   ```bash
   go test -v -race ./...
   GOOS=linux GOARCH=amd64 go build ./...
   ```
