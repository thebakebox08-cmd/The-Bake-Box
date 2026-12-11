import React, { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { HERO_CAKE_IMAGE } from '../data/defaults';
import {
  BLUEPRINT_LIMITS,
  type PriceOption,
  type Product,
  type ProductCategory,
} from '../types/bakery';
import { ProductImage } from './ProductImage';

interface AdminProductEditorModalProps {
  isOpen: boolean;
  editingProduct: Product | null;
  onClose: () => void;
  onSaved: (productName: string) => void;
  onError: (message: string) => void;
}

function compressProductImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxDim = 800;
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
          reject(new Error('Canvas unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(ev.target?.result ?? '');
    };
    reader.readAsDataURL(file);
  });
}

export function AdminProductEditorModal({
  isOpen,
  editingProduct,
  onClose,
  onSaved,
  onError,
}: AdminProductEditorModalProps) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ProductCategory>('cakes');
  const [basePrice, setBasePrice] = useState('780');
  const [flavorNote, setFlavorNote] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadedDataUrl, setUploadedDataUrl] = useState('');
  const [isVisibleInMenu, setIsVisibleInMenu] = useState(true);
  const [isAvailable, setIsAvailable] = useState(true);
  const [isFeatured, setIsFeatured] = useState(false);
  const [egglessEnabled, setEgglessEnabled] = useState(true);
  const [egglessPrice, setEgglessPrice] = useState('0');
  const [sizes, setSizes] = useState<PriceOption[]>([{ label: '500g', price: 750 }]);
  const [flavours, setFlavours] = useState<PriceOption[]>([]);
  const [addons, setAddons] = useState<PriceOption[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingProduct) {
      setName(editingProduct.name);
      setCategory(editingProduct.category);
      setBasePrice(String(editingProduct.basePrice ?? 0));
      setFlavorNote(editingProduct.flavorNote || '');
      setDescription(editingProduct.description || '');
      if (editingProduct.image?.startsWith('data:')) {
        setUploadedDataUrl(editingProduct.image);
        setImageUrl('');
      } else {
        setUploadedDataUrl('');
        setImageUrl(editingProduct.image || '');
      }
      setIsVisibleInMenu(editingProduct.isVisibleInMenu !== false);
      setIsAvailable(editingProduct.isAvailable !== false);
      setIsFeatured(Boolean(editingProduct.isFeatured));
      setEgglessEnabled(editingProduct.egglessEnabled !== false);
      setEgglessPrice(String(editingProduct.egglessPrice ?? 0));
      setSizes(editingProduct.sizes?.length ? editingProduct.sizes : []);
      setFlavours(editingProduct.flavours ?? []);
      setAddons(editingProduct.addons ?? []);
    } else {
      setName('');
      setCategory('cakes');
      setBasePrice('750');
      setFlavorNote('');
      setDescription('');
      setImageUrl('');
      setUploadedDataUrl('');
      setIsVisibleInMenu(true);
      setIsAvailable(true);
      setIsFeatured(false);
      setEgglessEnabled(true);
      setEgglessPrice('0');
      setSizes([{ label: '500g', price: 750 }]);
      setFlavours([]);
      setAddons([]);
    }
  }, [isOpen, editingProduct]);

  if (!isOpen) return null;

  const previewSrc = uploadedDataUrl || imageUrl.trim() || HERO_CAKE_IMAGE;

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressProductImage(file);
      if (dataUrl.length > BLUEPRINT_LIMITS.imageMax) {
        onError('Compressed image is still too large for Firestore. Please choose a smaller photo.');
        return;
      }
      setUploadedDataUrl(dataUrl);
      setImageUrl('');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to process image.');
    }
  }

  function updateOptionList(
    setter: React.Dispatch<React.SetStateAction<PriceOption[]>>,
    index: number,
    patch: Partial<PriceOption>
  ) {
    setter((prev) => prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)));
  }

  function removeOptionRow(setter: React.Dispatch<React.SetStateAction<PriceOption[]>>, index: number) {
    setter((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!db) {
      onError('Database is not initialized.');
      return;
    }

    const cleanName = name.trim().slice(0, BLUEPRINT_LIMITS.productNameMax);
    if (!cleanName) {
      onError('Product name is required.');
      return;
    }

    const finalImage = (uploadedDataUrl || imageUrl.trim() || HERO_CAKE_IMAGE).slice(
      0,
      BLUEPRINT_LIMITS.imageMax
    );

    const payload = {
      name: cleanName,
      category,
      basePrice: Math.max(0, Math.min(1000000, Number(basePrice) || 0)),
      flavorNote: flavorNote.trim().slice(0, BLUEPRINT_LIMITS.flavorNoteMax),
      description: description.trim().slice(0, BLUEPRINT_LIMITS.descriptionMax),
      image: finalImage,
      isVisibleInMenu,
      isAvailable,
      isFeatured,
      egglessEnabled,
      egglessPrice: Math.max(0, Math.min(100000, Number(egglessPrice) || 0)),
      sizes: sizes
        .filter((s) => s.label.trim())
        .slice(0, BLUEPRINT_LIMITS.maxArrayItems)
        .map((s) => ({ label: s.label.trim().slice(0, 80), price: Math.max(0, Number(s.price) || 0) })),
      flavours: flavours
        .filter((f) => f.label.trim())
        .slice(0, BLUEPRINT_LIMITS.maxArrayItems)
        .map((f) => ({ label: f.label.trim().slice(0, 80), price: Math.max(0, Number(f.price) || 0) })),
      addons: addons
        .filter((a) => a.label.trim())
        .slice(0, BLUEPRINT_LIMITS.maxArrayItems)
        .map((a) => ({ label: a.label.trim().slice(0, 80), price: Math.max(0, Number(a.price) || 0) })),
      updatedAt: serverTimestamp(),
    };

    setSaving(true);
    try {
      if (editingProduct && !editingProduct.id.startsWith('seed-')) {
        const path = `products/${editingProduct.id}`;
        try {
          await updateDoc(doc(db, 'products', editingProduct.id), payload);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        const path = 'products';
        try {
          await addDoc(collection(db, path), {
            ...payload,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      }
      onSaved(cleanName);
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={editingProduct ? 'Edit Product' : 'Add New Product'}
      className="fixed inset-0 z-[60] bg-espresso/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
    >
      <div className="w-full max-w-2xl max-h-[92vh] bg-cream rounded-[28px] shadow-2xl border border-espresso/15 flex flex-col overflow-hidden">
        <div className="px-6 py-4 bg-vanilla border-b border-espresso/10 flex items-center justify-between shrink-0">
          <h3 className="font-display-tight text-xl text-espresso">
            {editingProduct ? 'Edit Product' : 'Add New Product'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Product Editor"
            className="w-8 h-8 rounded-full bg-cream border border-espresso/12 text-espresso flex items-center justify-center hover:bg-biscuit/40 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5">
          {/* Image Upload & URL */}
          <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center p-4 rounded-2xl bg-vanilla border border-espresso/10">
            <div className="w-24 h-24 rounded-2xl overflow-hidden border border-espresso/10 shrink-0 bg-biscuit/40">
              <ProductImage src={previewSrc} alt={name || 'Product preview'} className="w-full h-full object-cover" />
            </div>
            <div className="flex-1 space-y-2 w-full">
              <label
                htmlFor="editImageFile"
                className="block text-xs font-bold uppercase tracking-wider text-cocoa"
              >
                Product Image
              </label>
              <input
                id="editImageFile"
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="block w-full text-xs text-espresso file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-espresso file:text-vanilla hover:file:bg-cherry cursor-pointer"
              />
              <input
                type="text"
                aria-label="Product Image URL or asset path"
                value={imageUrl}
                onChange={(e) => {
                  setUploadedDataUrl('');
                  setImageUrl(e.target.value);
                }}
                placeholder="Or paste image URL (https://...)"
                className="w-full rounded-xl bg-cream border border-espresso/12 px-3 py-2 text-xs font-medium text-espresso"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="editName"
                className="block text-xs font-bold uppercase tracking-wider text-cocoa mb-1"
              >
                Product Name *
              </label>
              <input
                id="editName"
                type="text"
                required
                maxLength={BLUEPRINT_LIMITS.productNameMax}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Belgian Dark Chocolate Truffle"
                className="w-full rounded-xl bg-vanilla border border-espresso/12 px-3.5 py-2.5 text-sm font-medium text-espresso"
              />
            </div>
            <div>
              <label
                htmlFor="editCategory"
                className="block text-xs font-bold uppercase tracking-wider text-cocoa mb-1"
              >
                Category *
              </label>
              <select
                id="editCategory"
                value={category}
                onChange={(e) => setCategory(e.target.value as ProductCategory)}
                className="w-full rounded-xl bg-vanilla border border-espresso/12 px-3.5 py-2.5 text-sm font-medium text-espresso"
              >
                <option value="cakes">Signature Cakes</option>
                <option value="boxes">Dessert Boxes</option>
                <option value="pastries">Pastries</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="editBasePrice"
                className="block text-xs font-bold uppercase tracking-wider text-cocoa mb-1"
              >
                Base Price *
              </label>
              <input
                id="editBasePrice"
                type="number"
                min={0}
                max={1000000}
                required
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
                className="w-full rounded-xl bg-vanilla border border-espresso/12 px-3.5 py-2.5 text-sm font-medium text-espresso tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="editFlavorNote"
                className="block text-xs font-bold uppercase tracking-wider text-cocoa mb-1"
              >
                Short Flavor Note
              </label>
              <input
                id="editFlavorNote"
                type="text"
                maxLength={BLUEPRINT_LIMITS.flavorNoteMax}
                value={flavorNote}
                onChange={(e) => setFlavorNote(e.target.value)}
                placeholder="e.g., 70% Belgian ganache & cocoa sponge"
                className="w-full rounded-xl bg-vanilla border border-espresso/12 px-3.5 py-2.5 text-sm font-medium text-espresso"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="editDescription"
              className="block text-xs font-bold uppercase tracking-wider text-cocoa mb-1"
            >
              Full Description
            </label>
            <textarea
              id="editDescription"
              rows={2}
              maxLength={BLUEPRINT_LIMITS.descriptionMax}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe ingredients, layers, and tasting notes..."
              className="w-full rounded-xl bg-vanilla border border-espresso/12 px-3.5 py-2.5 text-sm font-medium text-espresso resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="flex items-center justify-between p-3 rounded-xl bg-vanilla border border-espresso/10 cursor-pointer">
              <span className="text-xs font-semibold text-espresso">Show in Menu</span>
              <input
                type="checkbox"
                checked={isVisibleInMenu}
                onChange={(e) => setIsVisibleInMenu(e.target.checked)}
                className="w-4 h-4 accent-cherry"
              />
            </label>
            <label className="flex items-center justify-between p-3 rounded-xl bg-vanilla border border-espresso/10 cursor-pointer">
              <span className="text-xs font-semibold text-espresso">Available</span>
              <input
                type="checkbox"
                checked={isAvailable}
                onChange={(e) => setIsAvailable(e.target.checked)}
                className="w-4 h-4 accent-cherry"
              />
            </label>
            <label className="flex items-center justify-between p-3 rounded-xl bg-vanilla border border-espresso/10 cursor-pointer">
              <span className="text-xs font-semibold text-espresso">Featured</span>
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
                className="w-4 h-4 accent-cherry"
              />
            </label>
          </div>

          {/* Option Configurators */}
          {(
            [
              {
                title: 'Sizes / Portions (Replaces Base Price)',
                items: sizes,
                setter: setSizes,
                addLabel: 'Add Size',
              },
              {
                title: 'Flavours (Extra Price)',
                items: flavours,
                setter: setFlavours,
                addLabel: 'Add Flavour',
              },
              {
                title: 'Add-Ons (Extra Price)',
                items: addons,
                setter: setAddons,
                addLabel: 'Add Add-On',
              },
            ] as const
          ).map((group) => (
            <div
              key={group.title}
              className="p-4 rounded-2xl bg-vanilla border border-espresso/10 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-espresso">
                  {group.title}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    group.setter((prev) =>
                      prev.length >= BLUEPRINT_LIMITS.maxArrayItems
                        ? prev
                        : [...prev, { label: '', price: 0 }]
                    )
                  }
                  className="inline-flex items-center gap-1 text-xs font-bold text-cherry hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{group.addLabel}</span>
                </button>
              </div>
              <div className="space-y-2">
                {group.items.map((row, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      aria-label={`${group.title} label ${idx + 1}`}
                      value={row.label}
                      onChange={(e) =>
                        updateOptionList(group.setter, idx, { label: e.target.value })
                      }
                      placeholder="Option label (e.g., 1 kg)"
                      className="flex-1 rounded-lg bg-cream border border-espresso/12 px-3 py-1.5 text-xs font-medium text-espresso"
                    />
                    <input
                      type="number"
                      aria-label={`${group.title} price ${idx + 1}`}
                      min={0}
                      value={row.price}
                      onChange={(e) =>
                        updateOptionList(group.setter, idx, {
                          price: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-24 rounded-lg bg-cream border border-espresso/12 px-2.5 py-1.5 text-xs font-semibold text-espresso tabular-nums"
                    />
                    <button
                      type="button"
                      aria-label={`Remove option ${idx + 1}`}
                      onClick={() => removeOptionRow(group.setter, idx)}
                      className="w-8 h-8 rounded-lg bg-cherry/10 text-cherry flex items-center justify-center hover:bg-cherry hover:text-vanilla transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {/* Eggless Option */}
          <div className="p-4 rounded-2xl bg-vanilla border border-espresso/10 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={egglessEnabled}
                onChange={(e) => setEgglessEnabled(e.target.checked)}
                className="w-4 h-4 accent-cherry"
              />
              <span className="text-xs font-bold uppercase tracking-wider text-espresso">
                Offer Eggless Option
              </span>
            </label>
            <div className="flex items-center gap-2">
              <label htmlFor="editEgglessPrice" className="text-xs text-cocoa font-semibold">
                Extra Price:
              </label>
              <input
                id="editEgglessPrice"
                type="number"
                min={0}
                max={100000}
                value={egglessPrice}
                onChange={(e) => setEgglessPrice(e.target.value)}
                className="w-24 rounded-lg bg-cream border border-espresso/12 px-2.5 py-1.5 text-xs font-semibold text-espresso tabular-nums"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-lg bg-vanilla border border-espresso/12 text-sm font-semibold text-espresso"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-lg bg-cherry hover:bg-cherry-dark disabled:opacity-50 text-vanilla text-sm font-semibold shadow-sm"
            >
              {saving ? 'Saving...' : 'Save Product'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
