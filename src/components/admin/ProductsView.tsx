import { useMemo, useState } from 'react';
import {
  Edit2,
  Eye,
  EyeOff,
  Plus,
  Search,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Category, PriceOption, Product } from '../../types/bakery';
import { BLUEPRINT_LIMITS } from '../../types/bakery';
import {
  createCategory,
  createProduct,
  deleteProduct,
  updateProduct,
} from '../../lib/adminApi';
import { uploadProductImage } from '../../lib/resizeImage';
import { BakeryImage, formatINR } from '../Brand';
import type { ToastTone } from '../ToastBanner';
import { getErrorMessage } from './adminUtils';

const IMAGE_CHOICES = [
  { label: 'Hero chocolate truffle', value: '/src/assets/images/hero_chocolate_truffle_1796994986907.webp' },
  { label: 'Cherry vanilla cake', value: '/src/assets/images/cake_cherry_vanilla_1796994987226.webp' },
  { label: 'Biscoff bento cake', value: '/src/assets/images/cake_biscoff_bento_1796994986995.webp' },
  { label: 'Assorted pastry box', value: '/src/assets/images/box_assorted_pastries_1796994987233.webp' },
  { label: 'Pistachio tart', value: '/src/assets/images/pastry_pistachio_tart_1796994986663.webp' },
];

interface ProductsViewProps {
  products: Product[];
  categories: Category[];
  currencySymbol: string;
  onRefresh: () => Promise<void>;
  showToast: (message: string, tone?: ToastTone) => void;
}

export function ProductsView({
  products,
  categories,
  currencySymbol,
  onRefresh,
  showToast,
}: ProductsViewProps) {
  const [search, setSearch] = useState('');
  const [editingProduct, setEditingProduct] = useState<Product | 'new' | null>(null);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [busy, setBusy] = useState(false);

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return products;
    return products.filter(
      (product) =>
        product.name.toLowerCase().includes(query) ||
        product.category.toLowerCase().includes(query)
    );
  }, [products, search]);

  const handleSaveProduct = async (draft: ProductDraft, id?: string) => {
    setBusy(true);
    try {
      if (id) {
        await updateProduct(id, draft);
      } else {
        await createProduct(draft);
      }
      await onRefresh();
      setEditingProduct(null);
      showToast('All changes saved', 'success');
    } catch (error) {
      showToast(getErrorMessage(error, 'Could not save the product.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    const confirmed = window.confirm(
      `Delete "${product.name}" from the menu? This cannot be undone.`
    );
    if (!confirmed) return;

    setBusy(true);
    try {
      await deleteProduct(product.id);
      await onRefresh();
      showToast(`Deleted "${product.name}"`, 'success');
    } catch (error) {
      showToast(getErrorMessage(error, 'Could not delete the product.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async (product: Product, field: 'isAvailable' | 'isVisibleInMenu') => {
    setBusy(true);
    try {
      await updateProduct(product.id, { [field]: !product[field] });
      await onRefresh();
      showToast('Product status updated', 'success');
    } catch (error) {
      showToast(getErrorMessage(error, 'Could not update the product.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddCategory = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    if (categories.some((category) => category.name.toLowerCase() === trimmed.toLowerCase())) {
      showToast('That category already exists', 'error');
      return;
    }

    setBusy(true);
    try {
      await createCategory({ name: trimmed, description: `Freshly baked ${trimmed.toLowerCase()}.` });
      await onRefresh();
      setNewCategoryName('');
      showToast(`Category "${trimmed}" added`, 'success');
    } catch (error) {
      showToast(getErrorMessage(error, 'Could not add the category.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-extrabold text-[#3D1F16]">
            Product &amp; Category Management
          </h1>
          <p className="text-sm text-[#6B5E55]">
            Add cakes, upload photos, toggle stock status, and organise menu sections.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditingProduct('new')}
          disabled={busy}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#6E4A3A] hover:bg-[#4A251B] disabled:opacity-60 text-[#F9F6F1] text-xs font-bold uppercase tracking-wider shadow-sm"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Add Product</span>
        </button>
      </div>

      <div className="bg-[#F9F6F1] border border-[#E2D7C8] rounded-xl p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#5C4A3E]">
          <Tag className="w-3.5 h-3.5 text-[#6E4A3A]" aria-hidden="true" />
          <span>Menu Categories</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {categories.map((category) => (
            <span
              key={category.id}
              className="px-3 py-1 rounded-full bg-[#EFE8DE] border border-[#DFD3C3] text-xs font-semibold text-[#3D1F16]"
            >
              {category.name}
            </span>
          ))}
          {categories.length === 0 && (
            <span className="text-xs text-[#6B5E55]">No categories yet.</span>
          )}
        </div>
        <form onSubmit={handleAddCategory} className="flex gap-2 max-w-md pt-1">
          <label className="sr-only" htmlFor="new-category">
            New category name
          </label>
          <input
            id="new-category"
            type="text"
            value={newCategoryName}
            onChange={(event) => setNewCategoryName(event.target.value)}
            maxLength={80}
            placeholder="New category name (e.g. Brownies, Gift Hampers)…"
            className="flex-1 px-3.5 py-2 rounded-xl bg-white border border-[#DFD3C3] text-xs"
          />
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-full bg-[#6E4A3A] text-[#F9F6F1] text-xs font-bold uppercase tracking-wider disabled:opacity-60"
          >
            {busy ? 'Adding...' : 'Add'}
          </button>
        </form>
      </div>

      <div className="relative max-w-md">
        <Search
          className="w-4 h-4 text-[#8C7B6E] absolute left-3.5 top-1/2 -translate-y-1/2"
          aria-hidden="true"
        />
        <input
          type="text"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search products by name or category…"
          aria-label="Search products"
          className="w-full pl-10 pr-4 py-2.5 rounded-full bg-[#F9F6F1] border border-[#E2D7C8] text-sm"
        />
      </div>

      <div className="bg-[#F9F6F1] border border-[#E2D7C8] rounded-xl divide-y divide-[#E5DACB]">
        {filteredProducts.length === 0 && (
          <p className="p-6 text-sm text-[#6B5E55]">No products match this search.</p>
        )}
        {filteredProducts.map((product) => (
          <div
            key={product.id}
            className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <BakeryImage
                src={product.image}
                alt={product.name}
                className="w-14 h-14 rounded-xl object-cover border border-[#DFD3C3] shrink-0"
              />
              <div className="min-w-0">
                <p className="font-heading text-sm font-bold text-[#3D1F16] truncate">
                  {product.name}
                </p>
                <p className="text-xs text-[#6B5E55]">
                  {product.category} •{' '}
                  <strong className="text-[#4A251B] tabular-nums">
                    {formatINR(product.basePrice, currencySymbol)}
                  </strong>
                  {product.sizes[0]?.label ? ` (${product.sizes[0].label})` : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleToggle(product, 'isAvailable')}
                disabled={busy}
                className={`px-3 py-1 rounded-full text-xs font-bold border ${
                  product.isAvailable !== false
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-stone-200 text-stone-700 border-stone-300'
                }`}
              >
                {product.isAvailable !== false ? 'In Stock' : 'Out of Stock'}
              </button>

              <button
                type="button"
                onClick={() => handleToggle(product, 'isVisibleInMenu')}
                disabled={busy}
                title={product.isVisibleInMenu !== false ? 'Visible on website' : 'Hidden from website'}
                aria-label={
                  product.isVisibleInMenu !== false ? 'Hide from website' : 'Show on website'
                }
                className="p-2 rounded-full bg-[#EFE8DE] hover:bg-[#E2D7C8] text-[#4A251B]"
              >
                {product.isVisibleInMenu !== false ? (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setEditingProduct(product)}
                disabled={busy}
                className="p-2 rounded-full bg-[#EFE8DE] hover:bg-[#E2D7C8] text-[#4A251B]"
                aria-label={`Edit ${product.name}`}
              >
                <Edit2 className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => handleDeleteProduct(product)}
                disabled={busy}
                className="p-2 rounded-full bg-[#EFE8DE] hover:bg-red-100 text-[#6B5E55] hover:text-red-700"
                aria-label={`Delete ${product.name}`}
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {editingProduct && (
        <ProductEditor
          product={editingProduct === 'new' ? null : editingProduct}
          categories={categories}
          currencySymbol={currencySymbol}
          busy={busy}
          onClose={() => setEditingProduct(null)}
          onSave={handleSaveProduct}
        />
      )}
    </div>
  );
}

type ProductDraft = Omit<Product, 'id' | 'createdAt' | 'updatedAt'>;

function emptyProduct(categoryName: string): ProductDraft {
  return {
    name: '',
    category: categoryName,
    basePrice: 500,
    flavorNote: '',
    description: '',
    image: IMAGE_CHOICES[0].value,
    isVisibleInMenu: true,
    isAvailable: true,
    isFeatured: false,
    egglessEnabled: true,
    egglessPrice: 0,
    sizes: [{ label: '500g', price: 500 }],
    flavours: [],
    addons: [],
  };
}

interface ProductEditorProps {
  product: Product | null;
  categories: Category[];
  currencySymbol: string;
  busy: boolean;
  onClose: () => void;
  onSave: (draft: ProductDraft, id?: string) => Promise<void>;
}

function ProductEditor({
  product,
  categories,
  currencySymbol,
  busy,
  onClose,
  onSave,
}: ProductEditorProps) {
  const [form, setForm] = useState<ProductDraft>(() =>
    product ? { ...product } : emptyProduct(categories[0]?.name || 'Signature Cakes')
  );
  const [uploadError, setUploadError] = useState('');

  const update = <K extends keyof ProductDraft>(key: K, value: ProductDraft[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const updateOption = (
    key: 'sizes' | 'flavours' | 'addons',
    index: number,
    patch: Partial<PriceOption>
  ) => {
    setForm((prev) => ({
      ...prev,
      [key]: prev[key].map((option, i) => (i === index ? { ...option, ...patch } : option)),
    }));
  };

  const addOption = (key: 'sizes' | 'flavours' | 'addons') => {
    setForm((prev) => ({
      ...prev,
      [key]: [...prev[key], { label: '', price: 0 }],
    }));
  };

  const removeOption = (key: 'sizes' | 'flavours' | 'addons', index: number) => {
    setForm((prev) => ({ ...prev, [key]: prev[key].filter((_, i) => i !== index) }));
  };

  const handleUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadError('');
    try {
      const publicUrl = await uploadProductImage(file);
      update('image', publicUrl);
    } catch (error) {
      setUploadError(getErrorMessage(error, 'Could not upload that image.'));
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = form.name.trim();
    if (name.length < 2) {
      setUploadError('Please enter a product name.');
      return;
    }

    const sizes = form.sizes.filter((option) => option.label.trim());
    const draft: ProductDraft = {
      ...form,
      name,
      description: form.description.trim(),
      flavorNote: form.flavorNote.trim(),
      basePrice: Math.max(0, Number(form.basePrice) || 0),
      egglessPrice: Math.max(0, Number(form.egglessPrice) || 0),
      sizes,
      flavours: form.flavours.filter((option) => option.label.trim()),
      addons: form.addons.filter((option) => option.label.trim()),
    };

    await onSave(draft, product?.id);
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#2B1D16]/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[#F9F6F1] border border-[#E2D7C8] rounded-2xl max-w-lg w-full p-6 space-y-4 my-8 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-lg font-extrabold text-[#3D1F16]">
            {product ? 'Edit Product' : 'Add New Product'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[#EFE8DE]"
            aria-label="Close product editor"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
          <div className="flex items-center gap-4">
            <BakeryImage
              src={form.image}
              alt={form.name || 'Preview'}
              className="w-20 h-20 rounded-xl object-cover border border-[#DFD3C3] shrink-0"
            />
            <div className="flex-1 space-y-2">
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-full bg-[#EFE8DE] border border-[#DFD3C3] text-xs font-bold text-[#4A251B] cursor-pointer">
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Upload Photo</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(event) => handleUpload(event.target.files?.[0])}
                />
              </label>
              <select
                value={IMAGE_CHOICES.some((choice) => choice.value === form.image) ? form.image : ''}
                onChange={(event) => update('image', event.target.value)}
                aria-label="Choose a bundled photo"
                className="w-full px-3 py-2 rounded-xl bg-white border border-[#DFD3C3] text-xs"
              >
                <option value="">Custom / uploaded image</option>
                {IMAGE_CHOICES.map((choice) => (
                  <option key={choice.value} value={choice.value}>
                    {choice.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {uploadError && (
            <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {uploadError}
            </p>
          )}

          <div>
            <label htmlFor="product-name" className="block text-xs font-bold text-[#5C4A3E] mb-1">
              Product Name
            </label>
            <input
              id="product-name"
              type="text"
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              maxLength={BLUEPRINT_LIMITS.productNameMax}
              required
              className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#DFD3C3] text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="product-category"
                className="block text-xs font-bold text-[#5C4A3E] mb-1"
              >
                Category
              </label>
              <select
                id="product-category"
                value={form.category}
                onChange={(event) => update('category', event.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#DFD3C3] text-sm"
              >
                {categories.map((category) => (
                  <option key={category.id} value={category.name}>
                    {category.name}
                  </option>
                ))}
                {!categories.some((category) => category.name === form.category) && (
                  <option value={form.category}>{form.category || 'Uncategorised'}</option>
                )}
              </select>
            </div>
            <div>
              <label
                htmlFor="product-price"
                className="block text-xs font-bold text-[#5C4A3E] mb-1"
              >
                Base Price ({currencySymbol})
              </label>
              <input
                id="product-price"
                type="number"
                min="0"
                value={form.basePrice}
                onChange={(event) => update('basePrice', Number(event.target.value) || 0)}
                className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#DFD3C3] text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label htmlFor="product-note" className="block text-xs font-bold text-[#5C4A3E] mb-1">
              Flavour Note
            </label>
            <input
              id="product-note"
              type="text"
              value={form.flavorNote}
              onChange={(event) => update('flavorNote', event.target.value)}
              maxLength={BLUEPRINT_LIMITS.flavorNoteMax}
              className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#DFD3C3] text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="product-description"
              className="block text-xs font-bold text-[#5C4A3E] mb-1"
            >
              Description
            </label>
            <textarea
              id="product-description"
              rows={3}
              value={form.description}
              onChange={(event) => update('description', event.target.value)}
              maxLength={BLUEPRINT_LIMITS.descriptionMax}
              className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#DFD3C3] text-sm"
            />
          </div>

          {(['sizes', 'flavours', 'addons'] as const).map((key) => (
            <div key={key} className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wider text-[#5C4A3E]">
                  {key === 'sizes' ? 'Sizes / Portions' : key === 'flavours' ? 'Flavours' : 'Add-ons'}
                </p>
                <button
                  type="button"
                  onClick={() => addOption(key)}
                  className="text-[11px] font-bold text-[#6E4A3A] hover:underline"
                >
                  + Add option
                </button>
              </div>
              {form[key].length === 0 && (
                <p className="text-[11px] text-[#8C6D58]">
                  {key === 'sizes' ? 'Base price is used when no sizes exist.' : 'None yet.'}
                </p>
              )}
              {form[key].map((option, index) => (
                <div key={index} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={option.label}
                    onChange={(event) => updateOption(key, index, { label: event.target.value })}
                    placeholder="Label"
                    aria-label={`Option ${index + 1} label`}
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#DFD3C3] text-xs"
                  />
                  <input
                    type="number"
                    min="0"
                    value={option.price}
                    onChange={(event) =>
                      updateOption(key, index, { price: Number(event.target.value) || 0 })
                    }
                    aria-label={`Option ${index + 1} price`}
                    className="w-20 px-2.5 py-1.5 rounded-lg bg-white border border-[#DFD3C3] text-xs tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => removeOption(key, index)}
                    className="p-1.5 rounded-full hover:bg-red-100 text-[#6B5E55] hover:text-red-700"
                    aria-label={`Remove option ${index + 1}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          ))}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                ['isVisibleInMenu', 'Show in Menu'],
                ['isAvailable', 'Available'],
                ['isFeatured', 'Featured'],
                ['egglessEnabled', 'Eggless Available'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center justify-between gap-2 p-3 rounded-xl bg-white border border-[#DFD3C3] cursor-pointer text-xs font-semibold text-[#3D1F16]"
              >
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(form[key])}
                  onChange={(event) => update(key, event.target.checked)}
                  className="w-4 h-4 accent-[#6E4A3A]"
                />
              </label>
            ))}
          </div>

          {form.egglessEnabled && (
            <div>
              <label
                htmlFor="product-eggless-price"
                className="block text-xs font-bold text-[#5C4A3E] mb-1"
              >
                Eggless Surcharge ({currencySymbol}) — 0 for complimentary
              </label>
              <input
                id="product-eggless-price"
                type="number"
                min="0"
                value={form.egglessPrice}
                onChange={(event) => update('egglessPrice', Number(event.target.value) || 0)}
                className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#DFD3C3] text-sm tabular-nums"
              />
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-full border border-[#DFD3C3] text-[#4A251B] text-xs font-bold uppercase tracking-wider"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="flex-1 py-2.5 rounded-full bg-[#6E4A3A] text-[#F9F6F1] text-xs font-bold uppercase tracking-wider disabled:opacity-60"
            >
              {busy ? 'Saving...' : 'Save Product'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
