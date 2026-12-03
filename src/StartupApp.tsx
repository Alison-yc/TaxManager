import { Suspense, lazy } from 'react'
import { StartupStatus } from './components/StartupStatus'
import { isSupabaseConfigured } from './lib/supabaseConfig'

const App = lazy(() => import('./App'))

export function StartupApp() {
  return isSupabaseConfigured() ? (
    <Suspense
      fallback={<StartupStatus loading="正在加载网站…" failure="网站资源加载较慢，请重试。" />}
    >
      <App />
    </Suspense>
  ) : (
    <main className="startup-status">
      <h1>未配置 Supabase</h1>
      <p>请将项目根目录的 <code>.env.example</code> 复制为 <code>.env.local</code>。</p>
      <p>
        填入项目 URL 和公开客户端密钥
        <code> VITE_SUPABASE_URL</code>、<code>VITE_SUPABASE_ANON_KEY</code>，然后重启开发服务。
      </p>
    </main>
  )
}
