import { createClient } from '@supabase/supabase-js'

import { supabaseUrl, supabasePublicKey } from './supabaseConfig'

export const supabase = createClient(supabaseUrl, supabasePublicKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
})
