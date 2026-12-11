import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import {
  averageVectors,
  buildProductEmbeddingText,
  normalizeVector,
  rankCatalogBySimilarity,
  type CatalogEmbeddingEntry,
  type ProductSearchInput,
} from './src/lib/similarity.ts';

const PORT = Number(process.env.PORT) || 3000;
const EMBEDDING_MODEL = 'gemini-embedding-2';
const MAX_CACHE_ENTRIES = 500;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const embeddingCache = new Map<string, number[]>();

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function setCachedEmbedding(key: string, vector: number[]): void {
  if (embeddingCache.has(key)) {
    embeddingCache.delete(key);
  } else if (embeddingCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = embeddingCache.keys().next().value;
    if (oldestKey) embeddingCache.delete(oldestKey);
  }
  embeddingCache.set(key, vector);
}

function parseDataUrlImage(dataUrl: string): { data: string; mimeType: string } | null {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

async function resolveProductImageInlineData(
  image?: string
): Promise<{ data: string; mimeType: string } | null> {
  if (!image || typeof image !== 'string') return null;
  if (image.startsWith('data:image/')) {
    return parseDataUrlImage(image);
  }
  if (image.startsWith('/src/assets/images/')) {
    const safeFilename = path.basename(image);
    if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/i.test(safeFilename)) {
      return null;
    }
    const diskPath = path.resolve(process.cwd(), 'src', 'assets', 'images', safeFilename);
    try {
      const buf = await fs.readFile(diskPath);
      const ext = path.extname(safeFilename).toLowerCase();
      const mimeType =
        ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      return { data: buf.toString('base64'), mimeType };
    } catch {
      return null;
    }
  }
  return null;
}

type EmbedPart =
  | string
  | {
      inlineData: {
        data: string;
        mimeType: string;
      };
    };

async function computeEmbedding(ai: GoogleGenAI, parts: EmbedPart[]): Promise<number[]> {
  const result = await ai.models.embedContent({
    model: EMBEDDING_MODEL,
    contents: parts,
  });

  const embeddings = result.embeddings ?? [];
  if (embeddings.length === 0 || !embeddings[0]?.values) {
    throw new Error('Embedding service returned an empty vector.');
  }
  if (embeddings.length === 1) {
    return normalizeVector(embeddings[0].values);
  }
  return averageVectors(
    embeddings.map((item) => item.values ?? []).filter((arr) => arr.length > 0)
  );
}

async function getProductEmbedding(
  ai: GoogleGenAI,
  product: ProductSearchInput
): Promise<CatalogEmbeddingEntry> {
  const text = buildProductEmbeddingText(product);
  const imageHash = crypto
    .createHash('sha256')
    .update(product.image ?? '')
    .digest('hex')
    .slice(0, 12);
  const textHash = crypto.createHash('sha256').update(text).digest('hex').slice(0, 12);
  const cacheKey = `${product.id}:${textHash}:${imageHash}`;

  const cached = embeddingCache.get(cacheKey);
  if (cached) {
    return { id: product.id, vector: cached };
  }

  const parts: EmbedPart[] = [text];
  const inlineImg = await resolveProductImageInlineData(product.image);
  if (inlineImg) {
    parts.push({ inlineData: inlineImg });
  }

  const vector = await computeEmbedding(ai, parts);
  setCachedEmbedding(cacheKey, vector);
  return { id: product.id, vector };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, model: EMBEDDING_MODEL });
  });

  app.post('/api/search/match', async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error:
            'Smart Search requires GEMINI_API_KEY in server secrets. Configure GEMINI_API_KEY in Settings > Secrets and try again.',
        });
      }

      const body = req.body as {
        queryText?: unknown;
        imageBase64?: unknown;
        imageMimeType?: unknown;
        products?: unknown;
      };

      const queryText = typeof body.queryText === 'string' ? body.queryText.trim().slice(0, 500) : '';
      const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const imageMimeType =
        typeof body.imageMimeType === 'string' ? body.imageMimeType.trim().toLowerCase() : '';
      const rawProducts = Array.isArray(body.products) ? body.products : [];

      if (!queryText && !imageBase64) {
        return res.status(400).json({
          error: 'Enter a craving description or upload a cake inspiration photo to search.',
        });
      }

      if (imageBase64 && !ALLOWED_MIME_TYPES.has(imageMimeType)) {
        return res.status(400).json({
          error: 'Unsupported image format. Please upload a JPEG, PNG, or WebP photo.',
        });
      }

      if (rawProducts.length === 0) {
        return res.json({ matches: [], totalIndexed: 0 });
      }

      const catalog: ProductSearchInput[] = rawProducts
        .slice(0, 50)
        .filter((item): item is ProductSearchInput => Boolean(item && typeof item.id === 'string' && typeof item.name === 'string'));

      const queryParts: EmbedPart[] = [];
      if (queryText) {
        queryParts.push(`Customer bakery craving or cake request: ${queryText}`);
      }
      if (imageBase64) {
        queryParts.push({
          inlineData: {
            data: imageBase64,
            mimeType: imageMimeType,
          },
        });
      }

      const queryVector = await computeEmbedding(ai, queryParts);
      const catalogEntries = await Promise.all(
        catalog.map((product) => getProductEmbedding(ai, product))
      );

      const matches = rankCatalogBySimilarity(queryVector, catalogEntries, catalog.length);
      return res.json({
        matches,
        totalIndexed: catalogEntries.length,
        model: EMBEDDING_MODEL,
      });
    } catch (err) {
      console.error('Semantic search error:', err);
      const message =
        err instanceof Error ? err.message : 'Unable to complete semantic menu matching.';
      const status =
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        typeof (err as { status?: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 500;
      return res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      plugins: disableHmr
        ? [
            {
              name: 'disable-hmr-client-ws',
              enforce: 'post',
              transform(code: string, id: string) {
                if (
                  id.replace(/\\/g, '/').endsWith('/vite/dist/client/client.mjs') &&
                  code.includes('transport.connect(createHMRHandler(handleMessage));')
                ) {
                  return {
                    code: code.replace(
                      'transport.connect(createHMRHandler(handleMessage));',
                      'void 0;'
                    ),
                    map: null,
                  };
                }
                return null;
              },
            },
          ]
        : [],
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ws: disableHmr ? false : { server: httpServer },
        watch: disableHmr ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`THE BAKE BOX server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
