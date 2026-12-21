import { createClient, type SupabaseClient } from '@supabase/supabase-js'
// OperationType is used as a string union for operation kind; define locally
export type OperationType = 'CREATE' | 'UPDATE' | 'DELETE' | 'WRITE' | 'LIST' | 'GET'
// Export a convenient value-based namespace so callers can do
// handleSupabaseError(err, OperationType.CREATE, path)
export const OperationType = { CREATE: 'CREATE', UPDATE: 'UPDATE', DELETE: 'DELETE', WRITE: 'WRITE', LIST: 'LIST', GET: 'GET' }

// Public Supabase config. The publishable (anon) key is safe to ship in the
// browser bundle; it is protected by row level security. Env vars override it.
const FALLBACK_SUPABASE_URL = 'https://pkoroigwgsinhudghews.supabase.co'
const FALLBACK_SUPABASE_KEY = 'sb_publishable_tZbFlzSvcwNcuv0VFuRJgw_3ZmmsT6Z'

const supabaseUrl = import.meta.env.VITE_PUBLIC_SUPABASE_URL || FALLBACK_SUPABASE_URL
const supabaseKey = import.meta.env.VITE_PUBLIC_SUPABASE_PUBLISHABLE_KEY || FALLBACK_SUPABASE_KEY

// Prerender/build-time flag: if true, Supabase client is not initialized
// This allows the app to render with seed data during static generation
const isPrerender = import.meta.env.VITE_PRERENDER === 'true'
const hasConfig = Boolean(supabaseUrl && supabaseKey)

/**
 * Inert client used at prerender/build time, or when env vars are missing.
 * Prevents createClient() from throwing at import time, which would break the
 * static build and the Playwright prerender step.
 */
function createInertClient(): SupabaseClient {
  const query: Record<string, unknown> = {}
  const chain = () => query
  const resolved = Promise.resolve({ data: null, error: null })
  Object.assign(query, {
    select: chain,
    insert: chain,
    update: chain,
    upsert: chain,
    delete: chain,
    eq: chain,
    neq: chain,
    limit: chain,
    order: chain,
    single: chain,
    maybeSingle: chain,
    then: resolved.then.bind(resolved),
    catch: resolved.catch.bind(resolved),
  })
  const auth = {
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    getSession: async () => ({ data: { session: null }, error: null }),
    getUser: async () => ({ data: { user: null }, error: null }),
    signInWithPassword: async () => ({
      data: { user: null, session: null },
      error: new Error('Supabase is not configured.'),
    }),
    signInWithOAuth: async () => ({
      data: null,
      error: new Error('Supabase is not configured.'),
    }),
    signOut: async () => ({ error: null }),
  }
  return { from: () => query, auth, channel: () => ({ on: () => ({ subscribe: () => ({}) }) }) } as unknown as SupabaseClient
}

export const supabase = isPrerender || !hasConfig
  ? createInertClient()
  : createClient(supabaseUrl, supabaseKey, {
      auth: {
        storage: typeof window !== 'undefined' ? window.sessionStorage : undefined,
        persistSession: true,
      },
    })

// Export auth getter for Supabase auth state changes
export const auth = supabase.auth

// Error handler for Supabase operations
export function handleSupabaseError(err: any, operation: OperationType, path: string): void {
  console.error(`Supabase error in ${operation}: ${path}`, err)
}
