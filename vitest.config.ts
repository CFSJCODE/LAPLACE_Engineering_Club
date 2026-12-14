import { defineConfig } from 'vitest/config'
import path from 'node:path'

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      // O guarda 'server-only' só faz sentido no bundler do Next; nos testes de Node é neutro.
      'server-only': path.resolve(import.meta.dirname, 'tests/stubs/server-only.ts'),
    },
  },
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/db/**/*.test.ts'],
    environment: 'node',
    // Os testes de banco compartilham um único banco de teste: rodam em sequência.
    fileParallelism: false,
    testTimeout: 30_000,
    setupFiles: ['tests/setup-env.ts'],
  },
})
