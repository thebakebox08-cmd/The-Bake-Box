import React, { useMemo, useRef, useState } from 'react';
import { Camera, Search, X } from 'lucide-react';
import { formatCurrency, getStartingPrice } from '../bakeBoxLogic';
import type { Product, ProductCategory, SemanticSearchMatch } from '../types/bakery';
import { ProductImage } from './ProductImage';

interface SmartMenuSectionProps {
  products: Product[];
  currencySymbol: string;
  onSelectProduct: (product: Product) => void;
}

type FilterCategory = 'all' | ProductCategory;

const CATEGORIES: { key: FilterCategory; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'cakes', label: 'Signature Cakes' },
  { key: 'boxes', label: 'Dessert Boxes' },
  { key: 'pastries', label: 'Pastries' },
];

const QUICK_CRAVINGS = [
  'Rich Belgian dark chocolate',
  'Eggless vanilla berry celebration cake',
  'Assorted gift box for a party',
];

const CATEGORY_LABELS: Record<string, string> = {
  cakes: 'Signature Cake',
  boxes: 'Dessert Box',
  pastries: 'Artisanal Pastry',
};

function resizeImageToBase64(
  file: File,
  maxDim = 768
): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image file.'));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        const commaIdx = dataUrl.indexOf(',');
        const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
        resolve({ dataUrl, base64, mimeType: 'image/jpeg' });
      };
      img.src = String(ev.target?.result ?? '');
    };
    reader.readAsDataURL(file);
  });
}

export function SmartMenuSection({
  products,
  currencySymbol,
  onSelectProduct,
}: SmartMenuSectionProps) {
  const [activeCategory, setActiveCategory] = useState<FilterCategory>('all');
  const [queryText, setQueryText] = useState('');
  const [uploadedPhoto, setUploadedPhoto] = useState<{
    name: string;
    dataUrl: string;
    base64: string;
    mimeType: string;
  } | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchMatches, setSearchMatches] = useState<SemanticSearchMatch[] | null>(null);
  const [activeQuerySummary, setActiveQuerySummary] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const visibleProducts = useMemo(
    () => products.filter((p) => p.isVisibleInMenu !== false),
    [products]
  );

  const matchScoreMap = useMemo(() => {
    const map = new Map<string, number>();
    if (searchMatches) {
      for (const m of searchMatches) {
        map.set(m.id, m.matchPercent);
      }
    }
    return map;
  }, [searchMatches]);

  const displayedProducts = useMemo(() => {
    const baseList =
      activeCategory === 'all'
        ? visibleProducts
        : visibleProducts.filter((p) => p.category === activeCategory);

    if (!searchMatches) return baseList;

    const orderMap = new Map<string, number>();
    searchMatches.forEach((m, index) => {
      orderMap.set(m.id, index);
    });

    return [...baseList]
      .filter((p) => orderMap.has(p.id))
      .sort((a, b) => (orderMap.get(a.id) ?? 999) - (orderMap.get(b.id) ?? 999));
  }, [visibleProducts, activeCategory, searchMatches]);

  async function runSemanticMatch(overrideText?: string, overridePhoto = uploadedPhoto) {
    const textToUse = (overrideText !== undefined ? overrideText : queryText).trim();
    if (!textToUse && !overridePhoto) {
      setSearchMatches(null);
      setSearchError(null);
      setActiveQuerySummary('');
      return;
    }

    setIsSearching(true);
    setSearchError(null);

    try {
      const response = await fetch('/api/search/match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          queryText: textToUse,
          imageBase64: overridePhoto?.base64 || undefined,
          imageMimeType: overridePhoto?.mimeType || undefined,
          products: visibleProducts.map((p) => ({
            id: p.id,
            name: p.name,
            category: p.category,
            basePrice: p.basePrice,
            flavorNote: p.flavorNote,
            description: p.description,
            image: p.image,
            egglessEnabled: p.egglessEnabled,
            sizes: p.sizes,
            flavours: p.flavours,
            addons: p.addons,
          })),
        }),
      });

      const data = (await response.json()) as {
        matches?: SemanticSearchMatch[];
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || 'Menu matching failed. Please try again.');
      }

      setSearchMatches(Array.isArray(data.matches) ? data.matches : []);
      const parts = [
        textToUse ? `"${textToUse}"` : '',
        overridePhoto ? `photo (${overridePhoto.name})` : '',
      ].filter(Boolean);
      setActiveQuerySummary(parts.join(' + '));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to connect to the search service.';
      setSearchError(message);
    } finally {
      setIsSearching(false);
    }
  }

  async function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSearchError(null);
    try {
      const resized = await resizeImageToBase64(file);
      const nextPhoto = {
        name: file.name,
        dataUrl: resized.dataUrl,
        base64: resized.base64,
        mimeType: resized.mimeType,
      };
      setUploadedPhoto(nextPhoto);
      await runSemanticMatch(queryText, nextPhoto);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Unable to process image.');
    }
  }

  function clearSearch() {
    setQueryText('');
    setUploadedPhoto(null);
    setSearchMatches(null);
    setSearchError(null);
    setActiveQuerySummary('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    void runSemanticMatch();
  }

  return (
    <section id="menu" className="py-10 sm:py-14 scroll-mt-20">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 mb-6">
        <div>
          <span className="text-xs font-bold uppercase tracking-[0.14em] text-cherry">
            Fresh Out of the Oven
          </span>
          <h2 className="font-display-tight text-3xl sm:text-4xl text-espresso mt-1">
            THE DAILY MENU
          </h2>
        </div>

        {/* Category Segmented Tabs */}
        <div
          role="tablist"
          aria-label="Filter menu by category"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-espresso/[0.06] border border-espresso/[0.06] self-start md:self-auto overflow-x-auto max-w-full"
        >
          {CATEGORIES.map((cat) => {
            const active = activeCategory === cat.key;
            return (
              <button
                key={cat.key}
                type="button"
                role="tab"
                aria-selected={active}
                data-category={cat.key}
                onClick={() => setActiveCategory(cat.key)}
                className={`px-3.5 py-3 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors min-h-[44px] ${
                  active
                    ? 'bg-cream text-espresso shadow-sm'
                    : 'text-cocoa hover:text-espresso'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Smart Craving & Cake Photo Match Toolbar */}
      <div className="mb-8 rounded-[20px] bg-cream border border-espresso/10 shadow-apple p-4 sm:p-5 space-y-3.5">
        <form onSubmit={handleFormSubmit} className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <label htmlFor="smartSearchInput" className="sr-only">
              Search cravings, flavours, or occasions
            </label>
            <Search
              className="w-4 h-4 text-cocoa absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="smartSearchInput"
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Describe a flavour, occasion, or craving (e.g. eggless dark truffle)..."
              className="w-full rounded-xl bg-vanilla/85 border border-espresso/12 pl-10 pr-4 py-2.5 text-sm font-medium text-espresso placeholder:text-cocoa/70 focus:outline-none focus:ring-2 focus:ring-cherry/40"
            />
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
            <input
              ref={fileInputRef}
              id="smartPhotoInput"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhotoSelected}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-vanilla hover:bg-biscuit/60 border border-espresso/12 text-xs sm:text-sm font-semibold text-espresso whitespace-nowrap shrink-0 transition-colors"
            >
              <Camera className="w-4 h-4 text-cherry" aria-hidden="true" />
              <span>{uploadedPhoto ? 'Change Photo' : 'Match Cake Photo'}</span>
            </button>

            <button
              type="submit"
              disabled={isSearching || (!queryText.trim() && !uploadedPhoto)}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-cherry hover:bg-cherry-dark disabled:bg-cocoa/40 disabled:cursor-not-allowed text-vanilla text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              {isSearching ? 'Matching...' : 'Find Matches'}
            </button>

            {(queryText || uploadedPhoto || searchMatches) && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="Clear search filters"
                className="inline-flex items-center justify-center gap-1 px-3.5 py-2.5 rounded-lg bg-espresso/[0.06] hover:bg-espresso/10 text-espresso text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </form>

        {/* Uploaded Inspiration Photo Preview & Quick Cravings */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-cocoa">Try:</span>
            {QUICK_CRAVINGS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => {
                  setQueryText(prompt);
                  void runSemanticMatch(prompt, uploadedPhoto);
                }}
                className="text-xs font-medium text-espresso bg-vanilla/90 hover:bg-biscuit/60 border border-espresso/10 px-3 py-1.5 rounded-lg transition-colors text-left sm:whitespace-nowrap"
              >
                {prompt}
              </button>
            ))}
          </div>

          {uploadedPhoto && (
            <div className="flex items-center gap-2.5 bg-vanilla border border-espresso/12 rounded-xl px-2.5 py-1.5">
              <img
                src={uploadedPhoto.dataUrl}
                alt={`Uploaded inspiration: ${uploadedPhoto.name}`}
                className="w-8 h-8 rounded-lg object-cover border border-espresso/10"
              />
              <span className="text-xs font-medium text-espresso max-w-[140px] truncate">
                {uploadedPhoto.name}
              </span>
              <button
                type="button"
                onClick={() => {
                  setUploadedPhoto(null);
                  if (fileInputRef.current) fileInputRef.current.value = '';
                  if (queryText.trim()) {
                    void runSemanticMatch(queryText, null);
                  } else {
                    setSearchMatches(null);
                    setActiveQuerySummary('');
                  }
                }}
                aria-label="Remove uploaded inspiration photo"
                className="text-xs font-semibold text-cherry hover:underline"
              >
                Remove
              </button>
            </div>
          )}
        </div>

        {/* Search Status / Error / Match Banner */}
        {searchError && (
          <div
            role="alert"
            className="rounded-xl bg-cherry/10 border border-cherry/20 px-4 py-2.5 text-xs font-semibold text-cherry flex items-center justify-between gap-3"
          >
            <span>{searchError}</span>
            <button type="button" onClick={() => setSearchError(null)} className="underline shrink-0">
              Dismiss
            </button>
          </div>
        )}

        {searchMatches && !searchError && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-cocoa border-t border-espresso/[0.08] pt-2.5">
            <span>
              Ranked {displayedProducts.length} menu items for{' '}
              <strong className="text-espresso">{activeQuerySummary}</strong>
            </span>
            <span className="tabular-nums font-medium">Sorted by similarity</span>
          </div>
        )}
      </div>

      {/* Menu Grid */}
      {isSearching ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6" aria-busy="true">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="rounded-[20px] bg-cream border border-espresso/10 overflow-hidden shadow-apple animate-pulse"
            >
              <div className="aspect-[4/3] bg-biscuit/40" />
              <div className="p-5 space-y-2.5">
                <div className="h-3 w-24 bg-biscuit/60 rounded" />
                <div className="h-5 w-48 bg-biscuit/70 rounded" />
                <div className="h-3 w-full bg-biscuit/40 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : displayedProducts.length === 0 ? (
        <div className="rounded-[24px] bg-cream border border-espresso/10 p-10 text-center space-y-3">
          <p className="font-display-tight text-lg text-espresso">
            No items match this filter yet
          </p>
          <p className="text-xs sm:text-sm text-cocoa">
            Explore all categories, clear your search, or design a bespoke bake below.
          </p>
          {(activeCategory !== 'all' || searchMatches) && (
            <button
              type="button"
              onClick={() => {
                setActiveCategory('all');
                clearSearch();
              }}
              className="px-5 py-2 rounded-lg bg-cherry text-vanilla text-xs font-semibold hover:bg-cherry-dark transition-colors"
            >
              Reset Menu View
            </button>
          )}
        </div>
      ) : (
        <div id="menuGrid" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {displayedProducts.map((item) => {
            const startPrice = getStartingPrice(item);
            const isOos = item.isAvailable === false;
            const hasSizes = Array.isArray(item.sizes) && item.sizes.length > 0;
            const matchPct = matchScoreMap.get(item.id);
            const metaParts = [
              CATEGORY_LABELS[item.category] ?? item.category,
              item.isFeatured ? 'Featured' : null,
              isOos ? 'Out of Stock' : 'Fresh Today',
              matchPct !== undefined ? `${matchPct}% match` : null,
            ].filter(Boolean);

            return (
              <article
                key={item.id}
                className={`bento-tile rounded-[20px] bg-cream overflow-hidden shadow-apple flex flex-col justify-between group ${
                  isOos ? 'opacity-80' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectProduct(item)}
                  className="text-left w-full flex flex-col justify-between flex-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cherry/40"
                >
                  <div className="w-full">
                    <div className="relative aspect-[4/3] bg-biscuit/35 overflow-hidden">
                      <ProductImage
                        src={item.image}
                        alt={item.name}
                        className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${
                          isOos ? 'grayscale-[45%]' : ''
                        }`}
                      />
                    </div>
                    <div className="p-5">
                      <p className="text-xs font-medium text-cocoa truncate tabular-nums">
                        {metaParts.join(' · ')}
                      </p>
                      <h3 className="font-display-tight text-lg text-espresso leading-snug mt-1.5 group-hover:text-cherry transition-colors">
                        {item.name}
                      </h3>
                      <p className="text-xs sm:text-sm text-cocoa mt-1.5 line-clamp-2 leading-relaxed">
                        {item.flavorNote || item.description}
                      </p>
                    </div>
                  </div>
                  <div className="px-5 pb-5 pt-2 w-full flex items-center justify-between gap-3 border-t border-espresso/[0.06]">
                    <div>
                      {hasSizes && (
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-cocoa block leading-none mb-0.5">
                          From
                        </span>
                      )}
                      <span className="font-display-tight text-xl text-espresso tabular-nums">
                        {formatCurrency(startPrice, currencySymbol)}
                      </span>
                    </div>
                    <span
                      className={`px-4 py-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors min-h-[44px] ${
                        isOos
                          ? 'bg-espresso/10 text-cocoa'
                          : 'bg-cherry/10 text-cherry group-hover:bg-cherry group-hover:text-vanilla'
                      }`}
                    >
                      {isOos ? 'Unavailable' : 'Customize'}
                    </span>
                  </div>
                </button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
