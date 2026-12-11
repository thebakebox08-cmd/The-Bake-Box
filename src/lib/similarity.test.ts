import test from 'node:test';
import assert from 'node:assert/strict';
import {
  averageVectors,
  buildProductEmbeddingText,
  cosineSimilarity,
  normalizeVector,
  rankCatalogBySimilarity,
} from './similarity';

test('cosineSimilarity returns 1 for identical vectors and 0 for orthogonal vectors', () => {
  assert.ok(Math.abs(cosineSimilarity([1, 2, 3], [2, 4, 6]) - 1) < 1e-9);
  assert.equal(cosineSimilarity([1, 0, 0], [0, 1, 0]), 0);
  assert.equal(cosineSimilarity([], [1, 2]), 0);
  assert.equal(cosineSimilarity([1, 2], [1, 2, 3]), 0);
});

test('normalizeVector produces unit length vector', () => {
  const unit = normalizeVector([3, 4]);
  assert.ok(Math.abs(unit[0] - 0.6) < 1e-9);
  assert.ok(Math.abs(unit[1] - 0.8) < 1e-9);
});

test('averageVectors computes normalized centroid of equal-dimension vectors', () => {
  const avg = averageVectors([
    [1, 0],
    [0, 1],
  ]);
  const expected = Math.SQRT1_2;
  assert.ok(Math.abs(avg[0] - expected) < 1e-9);
  assert.ok(Math.abs(avg[1] - expected) < 1e-9);
});

test('buildProductEmbeddingText includes flavours, eggless capability, and tasting notes', () => {
  const text = buildProductEmbeddingText({
    id: 'p1',
    name: 'Belgian Dark Chocolate Truffle',
    category: 'cakes',
    flavorNote: '70% ganache',
    description: 'Velvety cocoa sponge',
    egglessEnabled: true,
    sizes: [{ label: '500g' }, { label: '1 kg' }],
    flavours: [{ label: 'Hazelnut Crunch' }],
    addons: [{ label: 'Gold Drip Finish' }],
  });

  assert.match(text, /Belgian Dark Chocolate Truffle/);
  assert.match(text, /100% Eggless preparation option available/);
  assert.match(text, /Hazelnut Crunch/);
  assert.match(text, /Gold Drip Finish/);
});

test('rankCatalogBySimilarity ranks closest vectors first with monotonic matchPercent', () => {
  const query = [1, 0, 0];
  const ranked = rankCatalogBySimilarity(query, [
    { id: 'orthogonal', vector: [0, 1, 0] },
    { id: 'exact', vector: [0.9, 0.1, 0] },
    { id: 'medium', vector: [0.5, 0.5, 0] },
  ]);

  assert.deepEqual(
    ranked.map((r) => r.id),
    ['exact', 'medium', 'orthogonal']
  );
  assert.ok(ranked[0].score > ranked[1].score);
  assert.ok(ranked[0].matchPercent >= ranked[1].matchPercent);
});
