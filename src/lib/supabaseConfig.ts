export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? ''
export const supabasePublicKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? ''

export function isSupabaseConfigured() {
  try {
    const url = new URL(supabaseUrl)
    return Boolean(supabasePublicKey) && ['https:', 'http:'].includes(url.protocol)
  } catch {
    return false
  }
}
