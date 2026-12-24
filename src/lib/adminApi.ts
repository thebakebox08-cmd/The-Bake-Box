import { supabase } from '../supabase';
import type {
  Category,
  CustomStudioSettings,
  Order,
  Product,
  StoreSettings,
} from '../types/bakery';

/**
 * The storefront reads display columns only. `whatsappNumber` is deliberately
 * absent: anon has no grant for it, and the Worker reads it server-side.
 */
export const PUBLIC_STORE_COLUMNS = [
  'storeHours',
  'storeLocation',
  'currencySymbol',
  'updatedAt',
  'bakeryName',
  'tagline',
  'phoneDisplay',
  'email',
  'address',
  'mapUrl',
  'pickupInfo',
  'deliveryInfo',
  'aboutText',
  'heroEyebrow',
  'heroTitle',
  'heroSubtitle',
  'heroImage',
  'offerEnabled',
  'offerTitle',
  'offerText',
  'instagramUrl',
  'facebookUrl',
  'baker_lat',
  'baker_lng',
  'baker_address',
  'delivery_base_fare',
  'delivery_per_km_rate',
  'delivery_free_km',
  'delivery_buffer_fee',
].join(', ');

const LEGACY_STORE_COLUMNS = 'storeHours, storeLocation, currencySymbol, updatedAt';

function isMissingColumn(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    /column .* does not exist/i.test(error.message || '')
  );
}

/**
 * Loads public store copy. Falls back to the legacy four-column select when
 * migration 0004 has not been applied yet, so the site keeps rendering.
 */
export async function loadStoreSettings(): Promise<Partial<StoreSettings> | null> {
  const primary = await supabase.from('settings_store').select(PUBLIC_STORE_COLUMNS).single();
  if (!primary.error) return (primary.data as Partial<StoreSettings>) ?? null;
  if (!isMissingColumn(primary.error)) throw primary.error;

  const legacy = await supabase.from('settings_store').select(LEGACY_STORE_COLUMNS).single();
  if (legacy.error) throw legacy.error;
  return (legacy.data as Partial<StoreSettings>) ?? null;
}

/** Admin-only: includes the WhatsApp business number. */
export async function getAdminStoreSettings(): Promise<StoreSettings | null> {
  const { data, error } = await supabase
    .from('settings_store')
    .select('*')
    .eq('id', 1)
    .single();
  if (error) throw error;
  return (data as StoreSettings) ?? null;
}

export async function saveStoreSettings(patch: Partial<StoreSettings>): Promise<void> {
  const payload = { id: 1, ...patch, updatedAt: new Date().toISOString() };
  const { error } = await supabase
    .from('settings_store')
    .upsert(payload, { onConflict: 'id' })
    .select('id')
    .single();
  if (error) throw error;
}

export async function loadStudioSettings(): Promise<CustomStudioSettings | null> {
  const { data, error } = await supabase
    .from('settings_customstudio')
    .select('*')
    .eq('id', 1)
    .single();
  if (error) throw error;
  return (data as CustomStudioSettings) ?? null;
}

export async function saveStudioSettings(
  patch: Partial<CustomStudioSettings>
): Promise<void> {
  const payload = { id: 1, ...patch, updatedAt: new Date().toISOString() };
  const { error } = await supabase
    .from('settings_customstudio')
    .upsert(payload, { onConflict: 'id' })
    .select('id')
    .single();
  if (error) throw error;
}

/** Returns null when migration 0004 has not created the table yet. */
export async function loadCategories(): Promise<Category[] | null> {
  const { data, error } = await supabase
    .from('categories')
    .select('*')
    .order('sortOrder', { ascending: true });
  if (error) {
    if (error.code === '42P01' || /relation .* does not exist/i.test(error.message || '')) {
      return null;
    }
    throw error;
  }
  return (data as Category[]) ?? [];
}

export async function createCategory(input: {
  name: string;
  description?: string;
  image?: string;
  sortOrder?: number;
}): Promise<Category> {
  const { data, error } = await supabase
    .from('categories')
    .insert({
      name: input.name.trim(),
      description: input.description?.trim() ?? '',
      image: input.image?.trim() ?? '',
      sortOrder: input.sortOrder ?? 99,
    })
    .select()
    .single();
  if (error) throw error;
  return data as Category;
}

export async function updateCategory(
  id: string,
  patch: Partial<Category>
): Promise<void> {
  const { error } = await supabase
    .from('categories')
    .update({ ...patch, updatedAt: new Date().toISOString() })
    .eq('id', id)
    .select('id')
    .single();
  if (error) throw error;
}

export async function deleteCategory(id: string): Promise<void> {
  const { error } = await supabase.from('categories').delete().eq('id', id).select('id').single();
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

export async function updateProduct(id: string, patch: Partial<Product>): Promise<void> {
  const { error } = await supabase
    .from('products')
    .update({ ...patch, updatedAt: new Date().toISOString() })
    .eq('id', id)
    .select('id')
    .single();
  if (error) throw error;
}

export async function createProduct(
  input: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>
): Promise<Product> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('products')
    .insert({ ...input, createdAt: now, updatedAt: now })
    .select()
    .single();
  if (error) throw error;
  return data as Product;
}

export async function deleteProduct(id: string): Promise<void> {
  const { error } = await supabase.from('products').delete().eq('id', id).select('id').single();
  if (error) throw error;
}

/** Orders older than 72 hours are deleted by the Worker cron. */
export async function loadOrders(): Promise<Order[]> {
  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .is('deleted_at', null)
    .gt('expiresAt', nowIso)
    .order('createdAt', { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data as Order[]) ?? [];
}

export async function setOrderStatus(id: string, status: string): Promise<void> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData?.session?.access_token;
  if (!token) throw new Error('Admin session required.');
  const res = await fetch(`/api/admin/orders/${encodeURIComponent(id)}/status`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ status }),
  });
  if (!res.ok) {
    const message = await res.text().catch(() => '');
    throw new Error(message || `Order status update failed (${res.status})`);
  }
}

export function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: string }).code;
  const message = (error as { message?: string }).message || '';
  return code === '42P01' || /relation .* does not exist/i.test(message);
}
