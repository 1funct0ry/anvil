import type { APIRoute } from 'astro';
import { getAllProblems } from '../lib/content';

export const GET: APIRoute = () => {
  const items = getAllProblems().map((p) => ({
    id: p.id,
    slug: p.slug,
    trackId: p.trackId,
    trackName: p.trackName,
    title: p.title,
    cliName: p.cliName,
    difficulty: p.difficulty,
    concepts: p.concepts,
    stack: p.stack,
  }));

  return new Response(JSON.stringify(items), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
