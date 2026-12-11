export interface ProductSearchOption {
  label: string;
  price?: number;
}

export interface ProductSearchInput {
  id: string;
  name: string;
  category: 'cakes' | 'boxes' | 'pastries' | string;
  basePrice?: number;
  flavorNote?: string;
  description?: string;
  image?: string;
  egglessEnabled?: boolean;
  isAvailable?: boolean;
  sizes?: ProductSearchOption[];
  flavours?: ProductSearchOption[];
  addons?: ProductSearchOption[];
}

export interface CatalogEmbeddingEntry {
  id: string;
  vector: number[];
}

export interface SearchMatchResult {
  id: string;
  score: number;
  matchPercent: number;
}

export function normalizeVector(vec: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    sumSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(sumSq);
  if (norm === 0) return vec.map(() => 0);
  return vec.map((v) => v / norm);
}

export function averageVectors(vectors: number[][]): number[] {
  if (vectors.length === 0) return [];
  const dim = vectors[0]?.length ?? 0;
  if (dim === 0) return [];
  const sum = new Array<number>(dim).fill(0);
  let count = 0;
  for (const vec of vectors) {
    if (vec.length !== dim) continue;
    for (let i = 0; i < dim; i++) {
      sum[i] += vec[i];
    }
    count++;
  }
  if (count === 0) return [];
  return normalizeVector(sum.map((v) => v / count));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  if (denom === 0) return 0;
  return Math.max(-1, Math.min(1, dot / denom));
}

export function buildProductEmbeddingText(product: ProductSearchInput): string {
  const categoryLabels: Record<string, string> = {
    cakes: 'Signature artisanal celebration layer cake',
    boxes: 'Curated bakery dessert gift box assortment',
    pastries: 'Freshly baked patisserie tart pastry dessert',
  };

  const parts = [
    `Bakery Product: ${product.name}`,
    `Category: ${categoryLabels[product.category] ?? product.category}`,
    product.flavorNote ? `Tasting Notes: ${product.flavorNote}` : '',
    product.description ? `Description: ${product.description}` : '',
    product.egglessEnabled ? 'Dietary: 100% Eggless preparation option available' : '',
    Array.isArray(product.sizes) && product.sizes.length > 0
      ? `Sizes & Portions: ${product.sizes.map((s) => s.label).join(', ')}`
      : '',
    Array.isArray(product.flavours) && product.flavours.length > 0
      ? `Flavours: ${product.flavours.map((f) => f.label).join(', ')}`
      : '',
    Array.isArray(product.addons) && product.addons.length > 0
      ? `Add-ons: ${product.addons.map((a) => a.label).join(', ')}`
      : '',
  ].filter(Boolean);

  return parts.join('\n');
}

export function similarityToMatchPercent(score: number): number {
  if (!Number.isFinite(score)) return 0;
  // Cosine similarities for related cross-modal embeddings typically fall in ~0.30..0.95;
  // clamp cleanly to [0, 100] while preserving strict monotonic ordering.
  const clamped = Math.max(0, Math.min(1, score));
  return Math.round(clamped * 100);
}

export function rankCatalogBySimilarity(
  queryVector: number[],
  catalogEntries: CatalogEmbeddingEntry[],
  limit = 12
): SearchMatchResult[] {
  if (queryVector.length === 0 || catalogEntries.length === 0) return [];
  return catalogEntries
    .map((entry) => {
      const score = cosineSimilarity(queryVector, entry.vector);
      return {
        id: entry.id,
        score,
        matchPercent: similarityToMatchPercent(score),
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, limit));
}
