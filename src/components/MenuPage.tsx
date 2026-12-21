import { useMemo, useState } from 'react';
import type { CartItem, Category, Product } from '../types/bakery';
import { VegIndicator } from './Brand';
import { CategoryShelf } from './CategoryShelf';

interface MenuPageProps {
  products: Product[];
  categories: Category[];
  currencySymbol: string;
  cart: CartItem[];
  selectedCategory: string;
  onSelectCategory: (category: string) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onSelectProduct: (product: Product) => void;
  onNavigate?: (path: '/' | '/menu' | '/custom' | '/info') => void;
  isPaused?: boolean;
}

const CATEGORY_ALIASES: Record<string, string> = {
  cakes: 'Signature Cakes',
  boxes: 'Dessert Boxes',
  pastries: 'Fresh Pastries',
};

export function MenuPage({
  products,
  categories,
  currencySymbol,
  cart,
  selectedCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  onSelectProduct,
  onNavigate,
  isPaused = false,
}: MenuPageProps) {
  const [egglessOnly, setEgglessOnly] = useState(false);

  const normalizedCategoryName = (name: string) =>
    CATEGORY_ALIASES[name] ?? name;

  const visibleProducts = useMemo(() => {
    return products.filter((product) => {
      if (product.isVisibleInMenu === false) return false;
      if (selectedCategory !== 'All' && normalizedCategoryName(product.category) !== selectedCategory) return false;
      if (egglessOnly && !product.egglessEnabled) return false;
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        return (
          product.name.toLowerCase().includes(query) ||
          product.description.toLowerCase().includes(query) ||
          product.category.toLowerCase().includes(query)
        );
      }
      return true;
    });
  }, [products, selectedCategory, egglessOnly, searchQuery]);

  const groupedSections = useMemo(() => {
    const orderedNames = categories.map((category) => normalizedCategoryName(category.name));
    const seen = new Set<string>();
    const sections: Array<{ name: string; items: Product[] }> = [];

    const addSection = (name: string, items: Product[]) => {
      const normName = normalizedCategoryName(name);
      if (!seen.has(normName)) {
        seen.add(normName);
        sections.push({ name: normName, items });
      }
    };

    // Add ordered sections
    for (const name of orderedNames) {
      const sectionItems = visibleProducts.filter(
        (product) => normalizedCategoryName(product.category) === normalizedCategoryName(name)
      );
      addSection(name, sectionItems);
    }

    // Add extra sections (product categories not in orderedNames)
    const extraNames = Array.from(
      new Set(visibleProducts.map((product) => normalizedCategoryName(product.category)))
    ).filter((name) => !orderedNames.includes(name));

    for (const name of extraNames) {
      const sectionItems = visibleProducts.filter(
        (product) => normalizedCategoryName(product.category) === normalizedCategoryName(name)
      );
      addSection(name, sectionItems);
    }

    return sections.filter((section) => section.items.length > 0);
  }, [categories, visibleProducts]);

  const categoryTabs = ['All', ...categories.map((category) => normalizedCategoryName(category.name))];

  return (
    <section id="menu" className="mx-auto max-w-6xl px-4 pt-2 pb-6 sm:px-6 sm:pt-4 sm:pb-8 scroll-mt-20">
      <div className="mb-3 flex items-center gap-3 py-2">
        <h1 className="shrink-0 font-heading text-xl font-extrabold tracking-tight text-[#120D0B] sm:text-2xl">
          Menu
        </h1>

        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => onSelectCategory('All')}
            aria-pressed={selectedCategory === 'All'}
            className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-medium uppercase tracking-wider transition-colors ${
              selectedCategory === 'All'
                ? 'bg-[#6E4A3A] text-[#F9F6F1]'
                : 'bg-[#EFE8DE] text-[#5C4A3E] hover:bg-[#E4D9CA]'
            }`}
          >
            All
          </button>

          <button
            type="button"
            onClick={() => setEgglessOnly((prev) => !prev)}
            aria-pressed={egglessOnly}
            className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full border px-2.5 py-1.5 text-[11px] font-medium uppercase tracking-wider transition-colors ${
              egglessOnly
                ? 'border-[#2E7D32] bg-[#2E7D32] text-white'
                : 'border-[#DFD3C3] bg-[#EFE8DE] text-[#4A251B] hover:border-[#6E4A3A]'
            }`}
          >
            <span className="inline-flex scale-90">
              <VegIndicator eggless />
            </span>
            <span>100% Eggless</span>
          </button>

          {categoryTabs
            .filter((category) => category !== 'All')
            .map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => onSelectCategory(category)}
                aria-pressed={selectedCategory === category}
                className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-medium uppercase tracking-wider transition-colors ${
                  selectedCategory === category
                    ? 'bg-[#6E4A3A] text-[#F9F6F1]'
                    : 'bg-[#EFE8DE] text-[#5C4A3E] hover:bg-[#E4D9CA]'
                }`}
              >
                {category}
              </button>
            ))}
        </div>
      </div>

      {groupedSections.length === 0 ? (
        <div className="bg-[#F9F6F1] border border-[#E2D7C8] p-10 text-center space-y-3">
          <p className="font-heading text-lg font-bold text-[#3D1F16]">No matching bakes found</p>
          <p className="text-xs sm:text-sm text-[#6B5E55]">
            Try clearing your search filter or design a bespoke cake with our Custom Cake Studio.
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                onSelectCategory('All');
                setEgglessOnly(false);
              }}
              className="px-5 py-2 rounded-full border border-[#6E4A3A] text-[#4A251B] text-xs font-bold uppercase tracking-wider"
            >
              Reset Filters
            </button>
            <a
              href="/custom"
              onClick={(e) => {
                if (onNavigate) {
                  e.preventDefault();
                  onNavigate('/custom');
                }
              }}
              className="px-5 py-2 rounded-full bg-[#6E4A3A] text-[#F9F6F1] text-xs font-bold uppercase tracking-wider"
            >
              Build Custom Cake
            </a>
          </div>
        </div>
      ) : (
        <div className="space-y-8 sm:space-y-10">
          {groupedSections.map((section, index) => (
            <CategoryShelf
              key={section.name}
              categoryName={section.name}
              items={section.items}
              currencySymbol={currencySymbol}
              cart={cart}
              shelfIndex={index}
              isPaused={isPaused}
              onSelectProduct={onSelectProduct}
            />
          ))}
        </div>
      )}
    </section>
  );
}
