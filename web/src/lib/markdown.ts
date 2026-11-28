import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeSlug from 'rehype-slug';
import rehypeKatex from 'rehype-katex';
import rehypeShiki from '@shikijs/rehype';
import rehypeStringify from 'rehype-stringify';

export interface HeadingItem {
  depth: 2 | 3;
  id: string;
  text: string;
}

export interface RenderedMarkdown {
  html: string;
  headings: HeadingItem[];
}

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMath)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeSlug)
  .use(rehypeKatex)
  .use(rehypeShiki, {
    themes: {
      light: 'github-light-default',
      dark: 'github-dark-default',
    },
    defaultColor: false,
  })
  .use(rehypeStringify, { allowDangerousHtml: true });

function rewriteRelativeLinks(md: string, base: string): string {
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return md
    .replace(/\(\.\.\/TOC\.md(#[^)]+)?\)/g, (_, hash) => `(${normalizedBase}curriculum${hash ?? ''})`)
    .replace(/\(\.\/PROBLEMS\/([^)]+)\.md\)/gi, (_, name) => `(${normalizedBase}problems/${name.toLowerCase()})`)
    .replace(/\(\.\.\/PROBLEMS\/([^)]+)\.md\)/gi, (_, name) => `(${normalizedBase}problems/${name.toLowerCase()})`);
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#x26;|&amp;/g, '&')
    .replace(/&#x3C;|&lt;/g, '<')
    .replace(/&#x3E;|&gt;/g, '>')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&quot;/g, '"');
}

function extractHeadings(html: string): HeadingItem[] {
  const headings: HeadingItem[] = [];
  const regex = /<h([23])\s+id="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const depth = Number(match[1]) as 2 | 3;
    const id = match[2];
    const text = decodeEntities(match[3].replace(/<[^>]+>/g, '').trim());
    headings.push({ depth, id, text });
  }
  return headings;
}

export async function renderMarkdown(md: string, base: string): Promise<RenderedMarkdown> {
  const rewritten = rewriteRelativeLinks(md, base);
  const file = await processor.process(rewritten);
  const html = String(file);
  const headings = extractHeadings(html);
  return { html, headings };
}
