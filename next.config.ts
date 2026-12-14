import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ['firebase-admin', '@google-cloud/firestore', 'google-gax', 'google-auth-library'],
  // Login com Google pelo próprio domínio: o Firebase atende em /__/auth/ e o navegador não depende
  // de pop-up nem de armazenamento de terceiros (recomendação do Firebase para signInWithRedirect).
  async rewrites() {
    const authHost = `${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? 'demo-laplace'}.firebaseapp.com`
    return [{ source: '/__/auth/:path*', destination: `https://${authHost}/__/auth/:path*` }]
  },
  async headers() {
    return [
      {
        // /__/auth/ fica fora: o Firebase precisa abrir essas páginas num iframe do próprio site.
        source: '/((?!__/auth/).*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ]
  },
}

export default nextConfig
