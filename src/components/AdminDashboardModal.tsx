import React, { useEffect, useState } from 'react';
import { Plus, SlidersHorizontal, Trash2, X } from 'lucide-react';
import {
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from '../firebase';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from '../firebase';
import { formatCurrency, getStartingPrice, isAuthorizedAdminUser } from '../bakeBoxLogic';
import { STARTER_PRODUCTS } from '../data/defaults';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import {
  AUTHORIZED_ADMIN_EMAIL,
  BLUEPRINT_LIMITS,
  type CustomStudioSettings,
  type Product,
  type StoreSettings,
} from '../types/bakery';
import { AdminProductEditorModal } from './AdminProductEditorModal';
import { ProductImage } from './ProductImage';

interface AdminDashboardModalProps {
  isOpen: boolean;
  authUser: User | null;
  products: Product[];
  hasFirestoreProducts: boolean;
  storeSettings: StoreSettings;
  customStudioSettings: CustomStudioSettings;
  onClose: () => void;
  onToast: (title: string, message: string) => void;
}

type AdminTab = 'products' | 'customStudio' | 'settings';

export function AdminDashboardModal({
  isOpen,
  authUser,
  products,
  hasFirestoreProducts,
  storeSettings,
  customStudioSettings,
  onClose,
  onToast,
}: AdminDashboardModalProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('products');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);

  // Store Settings Draft
  const [waDraft, setWaDraft] = useState(storeSettings.whatsappNumber);
  const [hoursDraft, setHoursDraft] = useState(storeSettings.storeHours);
  const [locationDraft, setLocationDraft] = useState(storeSettings.storeLocation);
  const [currencyDraft, setCurrencyDraft] = useState(storeSettings.currencySymbol);

  // Custom Studio Draft
  const [studioDraft, setStudioDraft] = useState<CustomStudioSettings>(customStudioSettings);

  useEffect(() => {
    setWaDraft(storeSettings.whatsappNumber);
    setHoursDraft(storeSettings.storeHours);
    setLocationDraft(storeSettings.storeLocation);
    setCurrencyDraft(storeSettings.currencySymbol);
  }, [storeSettings]);

  useEffect(() => {
    setStudioDraft(customStudioSettings);
  }, [customStudioSettings]);

  // Supabase restores the OAuth session via redirect, so the authorization
  // check happens here instead of inside the popup handler.
  useEffect(() => {
    if (!authUser) return;
    if (!isAuthorizedAdminUser(authUser, AUTHORIZED_ADMIN_EMAIL)) {
      void signOut(auth);
      setAuthError(
        `This account (${authUser.email || 'unknown'}) is not authorized for ${AUTHORIZED_ADMIN_EMAIL} admin access.`
      );
    }
  }, [authUser]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editorOpen && !deleteTarget) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, editorOpen, deleteTarget, onClose]);

  if (!isOpen) return null;

  const isAdmin = isAuthorizedAdminUser(authUser, AUTHORIZED_ADMIN_EMAIL);

  async function verifySignedInUser(user: User) {
    if (!isAuthorizedAdminUser(user, AUTHORIZED_ADMIN_EMAIL)) {
      if (auth) await signOut(auth);
      throw new Error(
        `This account (${user.email || 'unknown'}) is not authorized for ${AUTHORIZED_ADMIN_EMAIL} admin access.`
      );
    }
  }

  async function handleGoogleSignIn() {
    if (!auth) {
      setAuthError('Supabase Auth is not initialized.');
      return;
    }
    setAuthError(null);
    setIsSigningIn(true);
    try {
      // Google OAuth redirects the browser; the session is restored on return.
      await signInWithPopup(auth, googleProvider);
      onToast('Redirecting', 'Continue with Google to finish signing in.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setIsSigningIn(false);
    }
  }

  async function handleEmailPasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!auth) {
      setAuthError('Supabase Auth is not initialized.');
      return;
    }
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      await verifySignedInUser(cred.user);
      setPassword('');
      onToast('Welcome Back', 'Signed in to Baker Admin Dashboard.');
    } catch (err) {
      const code = typeof err === 'object' && err && 'code' in err ? String(err.code) : '';
      let msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        msg = 'Invalid email or password.';
      } else if (code === 'auth/operation-not-allowed') {
        msg =
          'Email/Password sign-in is not enabled in Supabase. Use Sign in with Google above or enable the Email provider in Authentication → Providers.';
      } else if (code === 'auth/too-many-requests') {
        msg = 'Too many failed sign-in attempts. Please wait a moment and try again.';
      }
      setAuthError(msg);
    } finally {
      setIsSigningIn(false);
    }
  }

  async function handleLogout() {
    if (!auth) return;
    await signOut(auth);
    onToast('Signed Out', 'You have been signed out of Baker Admin.');
  }

  async function handleSeedStarterMenu() {
    if (!isAdmin || !db) return;
    const path = 'products';
    try {
      for (const item of STARTER_PRODUCTS) {
        await addDoc(collection(db, path), {
          ...item,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      onToast('Starter Menu Loaded', `${STARTER_PRODUCTS.length} signature bakes added to Firestore.`);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, path);
      } catch (wrapped) {
        onToast('Seed Failed', wrapped instanceof Error ? wrapped.message : 'Check Firestore rules.');
      }
    }
  }

  async function handleToggleFlag(product: Product, field: 'isVisibleInMenu' | 'isAvailable' | 'isFeatured') {
    if (!isAdmin || !db || product.id.startsWith('seed-')) return;
    const current = field === 'isFeatured' ? Boolean(product[field]) : product[field] !== false;
    const path = `products/${product.id}`;
    try {
      await updateDoc(doc(db, 'products', product.id), {
        [field]: !current,
        updatedAt: serverTimestamp(),
      });
      onToast('Menu Updated', `${product.name} updated live.`);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, path);
      } catch (wrapped) {
        onToast('Update Failed', wrapped instanceof Error ? wrapped.message : 'Permission error.');
      }
    }
  }

  async function handleConfirmDelete() {
    if (!isAdmin || !db || !deleteTarget || deleteTarget.id.startsWith('seed-')) {
      setDeleteTarget(null);
      return;
    }
    const target = deleteTarget;
    const path = `products/${target.id}`;
    try {
      await deleteDoc(doc(db, 'products', target.id));
      onToast('Product Deleted', `${target.name} removed from menu.`);
      setDeleteTarget(null);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, path);
      } catch (wrapped) {
        onToast('Delete Failed', wrapped instanceof Error ? wrapped.message : 'Permission error.');
      }
    }
  }

  async function handleSaveStoreSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin || !db) return;

    const cleanWhatsapp = waDraft.replace(/\D/g, '').slice(0, BLUEPRINT_LIMITS.whatsappNumberMax);
    if (cleanWhatsapp.length < 7 || !BLUEPRINT_LIMITS.whatsappPattern.test(cleanWhatsapp)) {
      onToast('Invalid WhatsApp Number', 'Enter at least 7 digits including country code.');
      return;
    }

    const cleanHours = hoursDraft.trim().slice(0, BLUEPRINT_LIMITS.storeHoursMax);
    if (!cleanHours) {
      onToast('Opening Hours Needed', 'Please enter your bakery opening hours.');
      return;
    }

    const cleanLocation = locationDraft.trim().slice(0, BLUEPRINT_LIMITS.storeLocationMax);
    const cleanCurrency = (currencyDraft.trim() || '₹').slice(0, BLUEPRINT_LIMITS.currencySymbolMax);

    const path = 'settings/store';
    const payload = {
      whatsappNumber: cleanWhatsapp,
      storeHours: cleanHours,
      storeLocation: cleanLocation,
      currencySymbol: cleanCurrency,
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'settings', 'store'), payload, { merge: true });
      onToast('Settings Saved', 'Store hours and WhatsApp routing updated live.');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, path);
      } catch (wrapped) {
        onToast('Save Failed', wrapped instanceof Error ? wrapped.message : 'Permission error.');
      }
    }
  }

  async function handleSaveCustomStudio(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin || !db) return;

    const cleanHeading = studioDraft.heading.trim().slice(0, BLUEPRINT_LIMITS.studioHeadingMax);
    const cleanSubmitText = studioDraft.submitButtonText
      .trim()
      .slice(0, BLUEPRINT_LIMITS.studioSubmitButtonMax);
    if (!cleanHeading || !cleanSubmitText) {
      onToast('Details Needed', 'Section heading and submit button label cannot be blank.');
      return;
    }

    const path = 'settings/customStudio';
    const payload = {
      enabled: studioDraft.enabled,
      badge: studioDraft.badge.trim().slice(0, BLUEPRINT_LIMITS.studioBadgeMax),
      heading: cleanHeading,
      description: studioDraft.description.trim().slice(0, BLUEPRINT_LIMITS.studioDescriptionMax),
      highlight1Badge: studioDraft.highlight1Badge.trim().slice(0, BLUEPRINT_LIMITS.studioHighlightBadgeMax),
      highlight1Title: studioDraft.highlight1Title.trim().slice(0, BLUEPRINT_LIMITS.studioHighlightTitleMax),
      highlight1Sub: studioDraft.highlight1Sub.trim().slice(0, BLUEPRINT_LIMITS.studioHighlightSubMax),
      highlight2Badge: studioDraft.highlight2Badge.trim().slice(0, BLUEPRINT_LIMITS.studioHighlightBadgeMax),
      highlight2Title: studioDraft.highlight2Title.trim().slice(0, BLUEPRINT_LIMITS.studioHighlightTitleMax),
      highlight2Sub: studioDraft.highlight2Sub.trim().slice(0, BLUEPRINT_LIMITS.studioHighlightSubMax),
      occasions: studioDraft.occasions.map((v) => v.trim()).filter(Boolean).slice(0, BLUEPRINT_LIMITS.maxArrayItems),
      flavors: studioDraft.flavors.map((v) => v.trim()).filter(Boolean).slice(0, BLUEPRINT_LIMITS.maxFlavorsItems),
      sizes: studioDraft.sizes.map((v) => v.trim()).filter(Boolean).slice(0, BLUEPRINT_LIMITS.maxArrayItems),
      minNoticeDays: Math.max(0, Math.min(365, Number(studioDraft.minNoticeDays) || 0)),
      notesPlaceholder: studioDraft.notesPlaceholder.trim().slice(0, BLUEPRINT_LIMITS.studioNotesPlaceholderMax),
      submitButtonText: cleanSubmitText,
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'settings', 'customStudio'), payload, { merge: true });
      onToast('Custom Studio Saved', 'Customer Custom Cake Studio updated live.');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, path);
      } catch (wrapped) {
        onToast('Save Failed', wrapped instanceof Error ? wrapped.message : 'Permission error.');
      }
    }
  }

  return (
    <>
      <div
        id="adminModal"
        role="dialog"
        aria-modal="true"
        aria-label="Baker Admin Dashboard"
        className="fixed inset-0 z-50 bg-espresso/50 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 md:p-6"
      >
        <div className="w-full max-w-5xl max-h-[94vh] bg-vanilla rounded-[28px] shadow-2xl border border-espresso/15 flex flex-col overflow-hidden">
          {/* Header */}
          <div className="px-5 sm:px-7 py-4 bg-cream border-b border-espresso/10 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-espresso text-biscuit flex items-center justify-center">
                <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display-tight text-lg sm:text-xl text-espresso leading-none">
                  BAKER ADMIN
                </h2>
                <p className="text-xs text-cocoa mt-0.5">
                  {isAdmin ? `Signed in as ${authUser?.email}` : 'Secure Store Management'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {isAdmin && (
                <button
                  id="adminLogoutBtn"
                  type="button"
                  onClick={handleLogout}
                  className="px-3.5 py-1.5 rounded-lg bg-espresso/10 hover:bg-espresso/15 text-espresso text-xs font-semibold transition-colors"
                >
                  Sign Out
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Admin"
                className="w-9 h-9 rounded-full bg-vanilla hover:bg-biscuit/60 text-espresso flex items-center justify-center border border-espresso/12 transition-colors"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {!isAdmin ? (
            /* Auth Gate */
            <div className="p-6 sm:p-10 overflow-y-auto flex-1 flex items-center justify-center">
              <div className="w-full max-w-md bg-cream rounded-[24px] border border-espresso/10 shadow-apple p-6 sm:p-8 space-y-5">
                <div className="text-center">
                  <p className="text-xs font-bold uppercase tracking-wider text-cherry">
                    Authorized Baker Access
                  </p>
                  <h3 className="font-display-tight text-2xl text-espresso mt-1.5">Baker Sign In</h3>
                  <p className="text-xs text-cocoa mt-1.5 leading-relaxed">
                    Sign in as <strong>{AUTHORIZED_ADMIN_EMAIL}</strong> to manage menu products,
                    Custom Cake Studio, and store WhatsApp settings.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isSigningIn}
                  onClick={handleGoogleSignIn}
                  className="w-full py-3 px-4 rounded-lg bg-espresso hover:bg-espresso/90 disabled:opacity-60 text-vanilla text-sm font-semibold shadow-sm transition-colors flex items-center justify-center gap-2.5"
                >
                  <span>{isSigningIn ? 'Signing In...' : 'Sign in with Google'}</span>
                </button>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-espresso/12" />
                  <span className="shrink mx-3 text-[11px] font-semibold uppercase tracking-wider text-cocoa">
                    Or Email &amp; Password
                  </span>
                  <div className="flex-grow border-t border-espresso/12" />
                </div>

                <form id="adminAuthForm" onSubmit={handleEmailPasswordSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="adminEmail"
                      className="block text-xs font-bold uppercase tracking-wider text-cocoa mb-1.5"
                    >
                      Baker Email
                    </label>
                    <input
                      id="adminEmail"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={AUTHORIZED_ADMIN_EMAIL}
                      className="w-full rounded-xl bg-vanilla border border-espresso/12 px-4 py-2.5 text-sm font-medium text-espresso focus:outline-none focus:ring-2 focus:ring-cherry/40"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="adminPassword"
                      className="block text-xs font-bold uppercase tracking-wider text-cocoa mb-1.5"
                    >
                      Password
                    </label>
                    <input
                      id="adminPassword"
                      type="password"
                      required
                      minLength={6}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl bg-vanilla border border-espresso/12 px-4 py-2.5 text-sm font-medium text-espresso focus:outline-none focus:ring-2 focus:ring-cherry/40"
                    />
                  </div>

                  {authError && (
                    <p
                      id="adminAuthError"
                      role="alert"
                      className="text-xs font-semibold text-cherry bg-cherry/10 px-3 py-2.5 rounded-xl"
                    >
                      {authError}
                    </p>
                  )}

                  <button
                    id="adminAuthSubmitBtn"
                    type="submit"
                    disabled={isSigningIn}
                    className="w-full py-3 rounded-lg bg-cherry hover:bg-cherry-dark disabled:opacity-60 text-vanilla text-sm font-semibold shadow-sm transition-colors"
                  >
                    {isSigningIn ? 'Signing In...' : 'Sign In with Email'}
                  </button>
                </form>
              </div>
            </div>
          ) : (
            /* Authenticated 3-Tab Workspace */
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="px-5 sm:px-7 py-3 bg-vanilla border-b border-espresso/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div role="tablist" className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-espresso/[0.06]">
                  {(
                    [
                      { id: 'products', label: 'Products & Menu' },
                      { id: 'customStudio', label: 'Custom Studio' },
                      { id: 'settings', label: 'Store Settings' },
                    ] as const
                  ).map((tab) => {
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveTab(tab.id)}
                        className={`px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                          active ? 'bg-cream text-espresso shadow-sm' : 'text-cocoa hover:text-espresso'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {activeTab === 'products' && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProduct(null);
                      setEditorOpen(true);
                    }}
                    className="px-4 py-2 rounded-lg bg-cherry hover:bg-cherry-dark text-vanilla text-xs sm:text-sm font-semibold shadow-sm transition-colors inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>Add Product</span>
                  </button>
                )}
              </div>

              {/* Tab 1: Products & Menu Manager */}
              {activeTab === 'products' && (
                <div className="p-5 sm:p-7 overflow-y-auto flex-1 space-y-4">
                  {!hasFirestoreProducts ? (
                    <div className="rounded-[24px] bg-cream border border-espresso/10 p-8 text-center space-y-3">
                      <p className="text-sm font-medium text-cocoa">
                        Your live Firestore menu is currently empty (showing starter preview items on
                        the storefront). Load the {STARTER_PRODUCTS.length} studio starter bakes into
                        Firestore or add your first custom product.
                      </p>
                      <button
                        type="button"
                        onClick={handleSeedStarterMenu}
                        className="px-5 py-2.5 rounded-lg bg-espresso hover:bg-cherry text-vanilla text-xs font-semibold transition-colors"
                      >
                        Load {STARTER_PRODUCTS.length} Starter Menu Items
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {products.map((p) => {
                        const visible = p.isVisibleInMenu !== false;
                        const available = p.isAvailable !== false;
                        const featured = Boolean(p.isFeatured);
                        return (
                          <div
                            key={p.id}
                            className="rounded-2xl bg-cream border border-espresso/10 p-4 shadow-sm flex flex-col justify-between gap-3"
                          >
                            <div className="flex gap-3.5">
                              <div className="w-20 h-20 rounded-xl overflow-hidden shrink-0 border border-espresso/10 bg-biscuit/30">
                                <ProductImage src={p.image} alt={p.name} className="w-full h-full object-cover" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-start justify-between gap-2">
                                  <h4 className="font-display-tight text-base text-espresso leading-tight truncate">
                                    {p.name}
                                  </h4>
                                  <span className="font-display-tight text-sm text-cherry shrink-0 tabular-nums">
                                    {formatCurrency(getStartingPrice(p), storeSettings.currencySymbol)}
                                  </span>
                                </div>
                                <p className="text-[11px] uppercase tracking-wider font-bold text-cocoa mt-0.5">
                                  {p.category}
                                </p>
                                <p className="text-xs text-cocoa line-clamp-2 mt-1">
                                  {p.flavorNote || p.description}
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-espresso/[0.07]">
                              <button
                                type="button"
                                onClick={() => handleToggleFlag(p, 'isVisibleInMenu')}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                                  visible
                                    ? 'bg-emerald-500/15 text-emerald-900'
                                    : 'bg-espresso/10 text-cocoa'
                                }`}
                              >
                                {visible ? 'Shown in Menu' : 'Hidden'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleFlag(p, 'isAvailable')}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                                  available
                                    ? 'bg-biscuit/80 text-espresso'
                                    : 'bg-cherry/15 text-cherry'
                                }`}
                              >
                                {available ? 'Available' : 'Out of Stock'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleFlag(p, 'isFeatured')}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                                  featured
                                    ? 'bg-espresso text-biscuit'
                                    : 'bg-vanilla border border-espresso/12 text-cocoa'
                                }`}
                              >
                                {featured ? 'Featured' : 'Feature'}
                              </button>

                              <div className="ml-auto flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingProduct(p);
                                    setEditorOpen(true);
                                  }}
                                  className="px-3 py-1 rounded-lg bg-vanilla hover:bg-biscuit/60 border border-espresso/12 text-xs font-semibold text-espresso"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(p)}
                                  className="px-3 py-1 rounded-lg bg-cherry/10 hover:bg-cherry text-cherry hover:text-vanilla text-xs font-semibold transition-colors"
                                >
                                  Delete
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Tab 2: Custom Studio Editor */}
              {activeTab === 'customStudio' && (
                <div className="p-5 sm:p-7 overflow-y-auto flex-1">
                  <form
                    onSubmit={handleSaveCustomStudio}
                    className="max-w-3xl bg-cream rounded-[24px] border border-espresso/10 p-5 sm:p-6 space-y-6 shadow-apple"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-espresso/10 pb-4">
                      <div>
                        <h3 className="font-display-tight text-lg text-espresso">
                          Custom Cake Studio Editor
                        </h3>
                        <p className="text-xs text-cocoa mt-0.5">
                          Customize headlines, highlights, occasions, flavors, sizes, and lead time.
                        </p>
                      </div>
                      <label className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-lg bg-vanilla border border-espresso/10 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={studioDraft.enabled}
                          onChange={(e) =>
                            setStudioDraft((s) => ({ ...s, enabled: e.target.checked }))
                          }
                          className="w-4 h-4 accent-cherry"
                        />
                        <span className="text-xs font-bold text-espresso">Show Studio on Website</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="studioBadge"
                          className="block text-xs font-bold uppercase tracking-wider text-cocoa mb-1"
                        >
                          Top Badge Text
                        </label>
                        <input
                          id="studioBadge"
                          type="text"
                          required
                          maxLength={BLUEPRINT_LIMITS.studioBadgeMax}
                          value={studioDraft.badge}
                          onChange={(e) => setStudioDraft((s) => ({ ...s, badge: e.target.value }))}
                          className="w-full rounded-xl bg-vanilla border border-espresso/12 px-3.5 py-2.5 text-sm font-medium text-espresso"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="studioHeading"
                          className="block text-xs font-bold uppercase tracking-wider text-cocoa mb-1"
                        >
                          Section Heading
                        </label>
                        <input
                          id="studioHeading"
                          type="text"
                          required
                          maxLength={BLUEPRINT_LIMITS.studioHeadingMax}
                          value={studioDraft.heading}
                          onChange={(e) => setStudioDraft((s) => ({ ...s, heading: e.target.value }))}
                          className="w-full rounded-xl bg-vanilla border border-espresso/12 px-3.5 py-2.5 text-sm font-medium text-espresso"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="studioDescription"
                        className="block text-xs font-bold uppercase tracking-wider text-cocoa mb-1"
                      >
                        Intro Description
                      </label>
                      <textarea
                        id="studioDescription"
                        rows={2}
                        maxLength={BLUEPRINT_LIMITS.studioDescriptionMax}
                        value={studioDraft.description}
                        onChange={(e) =>
                          setStudioDraft((s) => ({ ...s, description: e.target.value }))
                        }
                        className="w-full rounded-xl bg-vanilla border border-espresso/12 px-3.5 py-2.5 text-sm font-medium text-espresso resize-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {(
                        [
                          { key: 'occasions', title: 'Occasions' },
                          { key: 'flavors', title: 'Flavors' },
                          { key: 'sizes', title: 'Cake Sizes' },
                        ] as const
                      ).map((group) => (
                        <div
                          key={group.key}
                          className="p-4 rounded-2xl bg-vanilla border border-espresso/10 space-y-2.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-espresso">
                              {group.title}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setStudioDraft((s) => ({
                                  ...s,
                                  [group.key]: [...s[group.key], ''],
                                }))
                              }
                              className="text-xs font-bold text-cherry hover:underline"
                            >
                              + Add
                            </button>
                          </div>
                          <div className="space-y-2">
                            {studioDraft[group.key].map((val, idx) => (
                              <div key={idx} className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  aria-label={`${group.title} option ${idx + 1}`}
                                  value={val}
                                  onChange={(e) => {
                                    const nextVal = e.target.value;
                                    setStudioDraft((s) => ({
                                      ...s,
                                      [group.key]: s[group.key].map((item, i) =>
                                        i === idx ? nextVal : item
                                      ),
                                    }));
                                  }}
                                  className="flex-1 min-w-0 rounded-lg bg-cream border border-espresso/12 px-2.5 py-1.5 text-xs font-medium text-espresso"
                                />
                                <button
                                  type="button"
                                  aria-label={`Remove ${group.title} option ${idx + 1}`}
                                  onClick={() =>
                                    setStudioDraft((s) => ({
                                      ...s,
                                      [group.key]: s[group.key].filter((_, i) => i !== idx),
                                    }))
                                  }
                                  className="w-7 h-7 shrink-0 rounded-lg bg-cherry/10 text-cherry flex items-center justify-center"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label
                          htmlFor="studioMinNotice"
                          className="block text-xs font-bold uppercase tracking-wider text-cocoa mb-1"
                        >
                          Min Notice (Days)
                        </label>
                        <input
                          id="studioMinNotice"
                          type="number"
                          min={0}
                          max={365}
                          value={studioDraft.minNoticeDays}
                          onChange={(e) =>
                            setStudioDraft((s) => ({
                              ...s,
                              minNoticeDays: Math.max(0, Number(e.target.value) || 0),
                            }))
                          }
                          className="w-full rounded-xl bg-vanilla border border-espresso/12 px-3.5 py-2.5 text-sm font-medium text-espresso tabular-nums"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="studioSubmitText"
                          className="block text-xs font-bold uppercase tracking-wider text-cocoa mb-1"
                        >
                          Submit Button Label
                        </label>
                        <input
                          id="studioSubmitText"
                          type="text"
                          required
                          maxLength={BLUEPRINT_LIMITS.studioSubmitButtonMax}
                          value={studioDraft.submitButtonText}
                          onChange={(e) =>
                            setStudioDraft((s) => ({ ...s, submitButtonText: e.target.value }))
                          }
                          className="w-full rounded-xl bg-vanilla border border-espresso/12 px-3.5 py-2.5 text-sm font-medium text-espresso"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        className="px-6 py-3 rounded-lg bg-cherry hover:bg-cherry-dark text-vanilla text-sm font-semibold shadow-sm transition-colors"
                      >
                        Save Custom Cake Studio
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* Tab 3: Store Settings */}
              {activeTab === 'settings' && (
                <div className="p-5 sm:p-7 overflow-y-auto flex-1">
                  <form
                    onSubmit={handleSaveStoreSettings}
                    className="max-w-xl bg-cream rounded-[24px] border border-espresso/10 p-6 space-y-5 shadow-apple"
                  >
                    <div>
                      <h3 className="font-display-tight text-lg text-espresso">
                        Store &amp; Ordering Settings
                      </h3>
                      <p className="text-xs text-cocoa mt-0.5">
                        Changes update your customer website and WhatsApp order routing immediately.
                      </p>
                    </div>
                    <div>
                      <label
                        htmlFor="settingWhatsapp"
                        className="block text-xs font-bold uppercase tracking-wider text-cocoa mb-1.5"
                      >
                        WhatsApp Order Number (with Country Code, digits only)
                      </label>
                      <input
                        id="settingWhatsapp"
                        type="text"
                        required
                        maxLength={BLUEPRINT_LIMITS.whatsappNumberMax}
                        value={waDraft}
                        onChange={(e) => setWaDraft(e.target.value)}
                        placeholder="919876543210"
                        className="w-full rounded-xl bg-vanilla border border-espresso/12 px-4 py-2.5 text-sm font-medium text-espresso tabular-nums"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="settingHours"
                          className="block text-xs font-bold uppercase tracking-wider text-cocoa mb-1.5"
                        >
                          Opening Hours
                        </label>
                        <input
                          id="settingHours"
                          type="text"
                          required
                          maxLength={BLUEPRINT_LIMITS.storeHoursMax}
                          value={hoursDraft}
                          onChange={(e) => setHoursDraft(e.target.value)}
                          className="w-full rounded-xl bg-vanilla border border-espresso/12 px-4 py-2.5 text-sm font-medium text-espresso"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="settingCurrency"
                          className="block text-xs font-bold uppercase tracking-wider text-cocoa mb-1.5"
                        >
                          Currency Symbol
                        </label>
                        <input
                          id="settingCurrency"
                          type="text"
                          required
                          maxLength={BLUEPRINT_LIMITS.currencySymbolMax}
                          value={currencyDraft}
                          onChange={(e) => setCurrencyDraft(e.target.value)}
                          className="w-full rounded-xl bg-vanilla border border-espresso/12 px-4 py-2.5 text-sm font-medium text-espresso"
                        />
                      </div>
                    </div>
                    <div>
                      <label
                        htmlFor="settingLocation"
                        className="block text-xs font-bold uppercase tracking-wider text-cocoa mb-1.5"
                      >
                        Pickup / Delivery Note
                      </label>
                      <input
                        id="settingLocation"
                        type="text"
                        maxLength={BLUEPRINT_LIMITS.storeLocationMax}
                        value={locationDraft}
                        onChange={(e) => setLocationDraft(e.target.value)}
                        className="w-full rounded-xl bg-vanilla border border-espresso/12 px-4 py-2.5 text-sm font-medium text-espresso"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-6 py-3 rounded-lg bg-cherry hover:bg-cherry-dark text-vanilla text-sm font-semibold shadow-sm transition-colors"
                    >
                      Save Store Settings
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <AdminProductEditorModal
        isOpen={editorOpen}
        editingProduct={editingProduct}
        onClose={() => setEditorOpen(false)}
        onSaved={(name) => onToast('Product Saved', `${name} is now live.`)}
        onError={(msg) => onToast('Save Failed', msg)}
      />

      {/* Delete Confirmation Dialog */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Delete Product"
          className="fixed inset-0 z-[70] bg-espresso/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm bg-cream rounded-[24px] p-6 shadow-2xl border border-espresso/15 text-center space-y-4">
            <h4 className="font-display-tight text-xl text-espresso">Delete Product?</h4>
            <p className="text-sm text-cocoa">
              Permanently delete &ldquo;{deleteTarget.name}&rdquo; from your menu and database?
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="flex-1 py-2.5 rounded-lg bg-vanilla border border-espresso/12 text-sm font-semibold text-espresso"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="flex-1 py-2.5 rounded-lg bg-cherry hover:bg-cherry-dark text-vanilla text-sm font-semibold"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
