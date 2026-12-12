// Supabase compatibility layer.
// Firebase was fully removed; this module exposes the same API surface the
// admin components were written against, backed by Supabase (PostgREST + Auth).
// Keeping the surface stable avoids touching ~67 KB of JSX.
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { supabase } from './supabase';

export type User = SupabaseUser;

export const auth = supabase.auth;
export const db = { provider: 'supabase' } as const;
export const googleProvider = 'google' as const;

export const OperationType = {
  CREATE: 'CREATE',
  UPDATE: 'UPDATE',
  DELETE: 'DELETE',
  WRITE: 'WRITE',
} as const;
export type OperationType = (typeof OperationType)[keyof typeof OperationType];

export function handleFirestoreError(
  err: unknown,
  operation: OperationType,
  path: string
): never {
  console.error(`[supabase] ${operation} ${path} failed:`, err);
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err && 'message' in err
        ? String((err as { message: unknown }).message)
        : 'Database operation failed.';
  throw new Error(message);
}

export function serverTimestamp(): string {
  return new Date().toISOString();
}

export interface CollectionRef {
  table: string;
}
export interface DocRef {
  table: string;
  id?: string;
}

const SETTINGS_TABLES: Record<string, string> = {
  store: 'settings_store',
  customStudio: 'settings_customstudio',
};

export function collection(_db: unknown, table: string): CollectionRef {
  return { table };
}

export function doc(_db: unknown, tableOrPath: string, maybeId?: string): DocRef {
  if (tableOrPath === 'settings') {
    const key = maybeId ?? '';
    return {
      table: SETTINGS_TABLES[key] ?? `settings_${key.toLowerCase()}`,
      id: '1',
    };
  }
  return { table: tableOrPath, id: maybeId };
}

export async function addDoc(ref: CollectionRef | DocRef, data: Record<string, unknown>) {
  const now = serverTimestamp();
  const payload = { ...data, createdAt: data.createdAt ?? now, updatedAt: data.updatedAt ?? now };
  const { data: rows, error } = await supabase.from(ref.table).insert(payload).select();
  if (error) throw error;
  return { id: (rows?.[0] as { id?: string } | undefined)?.id };
}

export async function updateDoc(ref: DocRef, data: Record<string, unknown>) {
  if (!ref.id) throw new Error('updateDoc requires a document id.');
  const { error } = await supabase.from(ref.table).update(data).eq('id', ref.id);
  if (error) throw error;
}

export async function deleteDoc(ref: DocRef) {
  if (!ref.id) throw new Error('deleteDoc requires a document id.');
  const { error } = await supabase.from(ref.table).delete().eq('id', ref.id);
  if (error) throw error;
}

export async function setDoc(
  ref: DocRef,
  data: Record<string, unknown>,
  _options?: { merge?: boolean }
) {
  const isSettings = ref.table.startsWith('settings_');
  const row = { ...data, id: isSettings ? Number(ref.id ?? 1) : ref.id };
  const { error } = await supabase.from(ref.table).upsert(row, { onConflict: 'id' });
  if (error) throw error;
}

// Supabase auth errors use different codes than Firebase. Map them back so the
// existing Firebase message branches in the UI keep working.
function mapAuthCode(error: { code?: string; message: string }): string {
  const code = (error.code || '').toLowerCase();
  if (code === 'invalid_credentials') return 'auth/invalid-credential';
  if (code === 'user_not_found') return 'auth/user-not-found';
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') {
    return 'auth/too-many-requests';
  }
  if (code === 'email_provider_disabled' || code === 'provider_disabled') {
    return 'auth/operation-not-allowed';
  }
  return code ? `auth/${code}` : 'auth/unknown';
}

export async function signInWithEmailAndPassword(
  _auth: unknown,
  email: string,
  password: string
) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    throw Object.assign(new Error(error.message), { code: mapAuthCode(error) });
  }
  return { user: data.user };
}

export async function signInWithPopup(_auth: unknown, _provider: unknown) {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${window.location.origin}${window.location.pathname}` },
  });
  if (error) {
    throw Object.assign(new Error(error.message), { code: mapAuthCode(error) });
  }
  // OAuth redirects the browser, so there is no immediate credential object.
  return { user: null as SupabaseUser | null };
}

export async function signOut(_auth?: unknown) {
  await supabase.auth.signOut();
}

// Admin-only WhatsApp number RPC functions
// These gate on auth.jwt() -> 'app_metadata' ->> 'role' = 'admin'

export async function adminGetWhatsappNumber(): Promise<string> {
  const { data, error } = await supabase
    .from('settings_store').select('whatsappNumber').eq('id', 1).single();
  if (error) throw error;
  return data?.whatsappNumber ?? '';
}

export function adminSetWhatsappNumber(_phone: string): void {
  // Validation and save are handled in the admin component using the
  // existing setDoc path; the number is stored server-side and read by
  // the Worker on every request.
}
