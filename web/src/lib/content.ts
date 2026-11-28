import fs from 'node:fs';
import path from 'node:path';

export interface TrackMeta {
  id: string;
  name: string;
  fullTitle: string;
  summary: string;
}

export type DifficultyLevel = 'Basic' | 'Basic → Intermediate' | 'Intermediate';

export interface ProblemSpec {
  id: string;
  slug: string;
  filename: string;
  trackId: string;
  trackName: string;
  title: string;
  cliName: string;
  difficulty: DifficultyLevel;
  difficultyDetail: string;
  concepts: string;
  stack: string[];
  bodyMarkdown: string;
  exitCriteria: string[];
}

export const TRACKS: TrackMeta[] = [
  { id: '01', name: 'Concurrency', fullTitle: 'Concurrency & Parallel Coordination', summary: 'Goroutines, sync primitives, channels, pipelines, and structured concurrency.' },
  { id: '02', name: 'Network & APIs', fullTitle: 'High-Throughput Network Services & APIs', summary: 'Hardened HTTP servers, gRPC, WebSockets, SSE, rate limiters, and mTLS.' },
  { id: '03', name: 'Distributed', fullTitle: 'Distributed Systems & Cloud-Native', summary: 'Consensus, Raft, WAL, LSM storage, consistent hashing, and K8s controllers.' },
  { id: '04', name: 'CLI Tooling', fullTitle: 'CLI Tools & Developer Tooling', summary: 'Cobra/Viper CLIs, AST linters, codegen, TUIs, and static binaries.' },
  { id: '05', name: 'Streaming & ETL', fullTitle: 'Data Pipelines, Streaming & ETL', summary: 'Backpressure pipelines, watermarks, Bloom dedup, DLQs, and k-way merge.' },
  { id: '06', name: 'Systems & Proxies', fullTitle: 'Systems Programming & Proxies', summary: 'Zero-copy I/O, SOCKS5, DNS forwarders, L4/L7 proxies, and sandboxing.' },
  { id: '07', name: 'Automation', fullTitle: 'DevOps, Automation & Platform', summary: 'Infra DAGs, admission webhooks, GitOps drift sync, and guarded runbooks.' },
];

const CONTENT_DIR = path.resolve(process.cwd(), '../content');
const PROBLEMS_DIR = path.join(CONTENT_DIR, 'PROBLEMS');

function normalizeDifficulty(raw: string): DifficultyLevel {
  const lower = raw.toLowerCase();
  if (lower.startsWith('basic') && (lower.includes('intermediate') || lower.includes('→') || lower.includes('->'))) {
    return 'Basic → Intermediate';
  }
  if (lower.startsWith('intermediate')) {
    return 'Intermediate';
  }
  return 'Basic';
}

function parseStack(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.replace(/`/g, '').trim())
    .filter(Boolean)
    .slice(0, 8);
}

function extractExitCriteria(md: string): string[] {
  const idx = md.search(/^##\s+9\.\s+Detailed Exit Criteria/m);
  if (idx === -1) return [];
  const section = md.slice(idx);
  const lines = section.split('\n').slice(1);
  const criteria: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    const m = trimmed.match(/^(?:[-*]|\d+\.)\s+(?:\[[ xX]\]\s+)?(.+)$/);
    if (m) {
      criteria.push(m[1].trim());
    }
  }
  return criteria;
}

let cachedProblems: ProblemSpec[] | null = null;

export function getAllProblems(): ProblemSpec[] {
  if (cachedProblems) return cachedProblems;

  const files = fs
    .readdirSync(PROBLEMS_DIR)
    .filter((f) => f.endsWith('.md'))
    .sort();

  const problems: ProblemSpec[] = files.map((filename: string) => {
    const raw = fs.readFileSync(path.join(PROBLEMS_DIR, filename), 'utf-8');
    const lines = raw.split('\n');
    const h1 = lines[0]?.replace(/^#\s*/, '').trim() ?? filename;

    const id = filename.slice(0, 5);
    const trackId = filename.slice(0, 2);
    const track = TRACKS.find((t) => t.id === trackId) ?? TRACKS[0];
    const slug = filename.replace(/\.md$/i, '').toLowerCase();

    // Extract CLI name from H1 like: Problem 01.01: Concurrent TCP Port Scanner (`portscan`)
    const cliMatch = h1.match(/\(`([^`]+)`\)\s*$/);
    const cliName = cliMatch ? cliMatch[1] : slug.split('-').slice(1).join('-');
    const title = h1
      .replace(/^Problem\s+\d+\.\d+:\s*/i, '')
      .replace(/\s*\(`[^`]+`\)\s*$/, '')
      .trim();

    const diffMatch = raw.match(/\*\*Difficulty:\*\*\s*(.+)/);
    const difficultyDetail = diffMatch ? diffMatch[1].trim() : 'Intermediate';
    const difficulty = normalizeDifficulty(difficultyDetail);

    const conceptsMatch = raw.match(/\*\*Target(?:\s+\w+)?\s+Concepts:\*\*\s*(.+)/);
    const concepts = conceptsMatch ? conceptsMatch[1].trim() : '';

    const stackMatch = raw.match(/\*\*Engineering Stack:\*\*\s*(.+)/);
    const stack = stackMatch ? parseStack(stackMatch[1]) : [];

    // Strip the top H1 + metadata block up to the first '---'
    const firstHr = raw.indexOf('\n---\n');
    const bodyMarkdown = firstHr !== -1 ? raw.slice(firstHr + 5).trim() : lines.slice(1).join('\n').trim();

    const exitCriteria = extractExitCriteria(bodyMarkdown);

    return {
      id,
      slug,
      filename,
      trackId,
      trackName: track.name,
      title,
      cliName,
      difficulty,
      difficultyDetail,
      concepts,
      stack,
      bodyMarkdown,
      exitCriteria,
    };
  });

  cachedProblems = problems;
  return problems;
}

export function getCurriculumMarkdown(): string {
  const raw = fs.readFileSync(path.join(CONTENT_DIR, 'TOC.md'), 'utf-8');
  // Strip {#track-01} custom heading suffix so rehype-slug generates clean #track-01-... or inject explicit anchor
  return raw.replace(/^(###\s+Track\s+(\d{2}):\s+.+?)\s+\{#track-\2\}\s*$/gm, '<div id="track-$2" class="scroll-mt-20"></div>\n\n$1');
}
