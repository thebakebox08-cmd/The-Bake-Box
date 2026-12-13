import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { CartItem, Category, Product } from '../types/bakery';
import { BakeryEmblem, VegIndicator } from './Brand';
import { CategoryShelf } from './CategoryShelf';

interface MenuPageProps {
  products: Product[];
  categories: Category[];
  currencySymbol: string;
  cart: CartItem[];
  selectedCategory: string;
  onSelectCategory: (category: string) => void;
  onSelectProduct: (product: Product) => void;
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
  onSelectProduct,
  isPaused = false,
}: MenuPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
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
    <section id="menu" className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14 scroll-mt-20">
      <div className="text-center max-w-xl mx-auto mb-6 sm:mb-8">
        <BakeryEmblem />
        <h2 className="font-heading text-2xl sm:text-4xl font-extrabold text-[#3D1F16] tracking-tight mb-1.5">
          Our Cake &amp; Bakery Menu
        </h2>
        <p className="text-xs sm:text-sm text-[#6B5E55]">
          Swipe horizontally through each section, or tap a bake to choose its size, flavour and
          add-ons before adding it to your box.
        </p>
      </div>

      <div className="sticky top-[68px] sm:top-[72px] z-30 bg-[#F9F6F1]/95 backdrop-blur-md border border-[#E2D7C8] p-3.5 sm:p-4 mb-7 space-y-3 shadow-xs">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-[#8C7B6E] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search chocolate truffle, rasmalai, cheesecake, jar cake..."
              aria-label="Search the menu"
              className="w-full pl-10 pr-4 py-2 rounded-full bg-[#EFE8DE]/75 border border-[#DFD3C3] text-xs sm:text-sm text-[#3D1F16] placeholder-[#8C7B6E] focus:outline-none focus:border-[#6E4A3A]"
            />
          </div>

          <button
            type="button"
            onClick={() => setEgglessOnly((prev) => !prev)}
            aria-pressed={egglessOnly}
            className={`inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full text-[11px] sm:text-xs font-bold uppercase tracking-wider border transition-colors shrink-0 ${
              egglessOnly
                ? 'bg-[#2E7D32] text-white border-[#2E7D32]'
                : 'bg-[#EFE8DE]/75 text-[#4A251B] border-[#DFD3C3] hover:border-[#6E4A3A]'
            }`}
          >
            <VegIndicator eggless />
            <span>100% Eggless</span>
          </button>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {categoryTabs.map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => onSelectCategory(category)}
              aria-pressed={selectedCategory === category}
              className={`shrink-0 px-4 py-2.5 rounded-full text-[11px] sm:text-xs font-bold tracking-wider uppercase transition-colors ${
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
                setSearchQuery('');
                onSelectCategory('All');
                setEgglessOnly(false);
              }}
              className="px-5 py-2 rounded-full border border-[#6E4A3A] text-[#4A251B] text-xs font-bold uppercase tracking-wider"
            >
              Reset Filters
            </button>
            <a
              href="#custom"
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
