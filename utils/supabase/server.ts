import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

import { backendFetch } from './transport'

export async function createClient() {
  const cookieStore = await cookies()

  // Fallback to placeholder to prevent crash during build/init if env vars are missing
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co'
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-key'

  // Debug: Check if environment variables are properly loaded
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    console.error('⚠️ Supabase 环境变量未配置！')
    console.error('需要配置: NEXT_PUBLIC_SUPABASE_URL 和 NEXT_PUBLIC_SUPABASE_ANON_KEY')
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
      console.error('❌ NEXT_PUBLIC_SUPABASE_URL 缺失')
    }
    if (!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      console.error('❌ NEXT_PUBLIC_SUPABASE_ANON_KEY 缺失')
    }
  }

  return createServerClient(
    supabaseUrl,
    supabaseKey,
    {
      global: { fetch: backendFetch(supabaseUrl) },
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll(values) {
          try {
            values.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Server Components are read-only. Middleware persists refreshed cookies.
          }
        },
      }
    }
  )
}
