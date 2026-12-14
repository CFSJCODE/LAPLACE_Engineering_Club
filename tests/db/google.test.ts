import { describe, it, expect } from 'vitest'
import { docs } from './helpers'
import { loginWithGoogle, login, registerUser } from '@/server/auth/service'

// As rotas REST do emulador (login por senha e pelo Google) só atendem o projeto com que o emulador
// foi iniciado. Por isso este arquivo usa o projeto local demo-laplace, com e-mails únicos por execução.
process.env.FIREBASE_PROJECT_ID = 'demo-laplace'
const run = Date.now().toString(36)
const gEmail = `gi-${run}@exemplo.test`
const pEmail = `senha-${run}@exemplo.test`

// O emulador do Auth aceita um "id_token" do Google sem assinatura: simula a janela do Google.
async function idTokenFor(provider: 'google' | 'senha', claims: Record<string, unknown>) {
  const host = process.env.FIREBASE_AUTH_EMULATOR_HOST
  if (provider === 'google') {
    const res = await fetch(`http://${host}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo-key`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requestUri: 'http://localhost', postBody: `id_token=${encodeURIComponent(JSON.stringify(claims))}&providerId=google.com`, returnSecureToken: true }),
    })
    return ((await res.json()) as { idToken: string }).idToken
  }
  const res = await fetch(`http://${host}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...claims, returnSecureToken: true }),
  })
  return ((await res.json()) as { idToken: string }).idToken
}

describe('entrar com Google', () => {
  it('cria o perfil de cliente na primeira entrada, com e-mail confirmado, e devolve a sessão', async () => {
    const tok = await idTokenFor('google', { sub: `g-${run}`, email: gEmail.toUpperCase(), email_verified: true, name: 'Gi Google' })
    const { token } = await loginWithGoogle(tok)
    expect(token.length).toBeGreaterThan(100)
    const [u] = await docs<{ role: string; emailVerified: boolean; email: string; fullName: string }>('users', ['email', '==', gEmail])
    expect(u).toMatchObject({ role: 'cliente', emailVerified: true, fullName: 'Gi Google' })
  })

  it('a segunda entrada reaproveita o perfil e não muda o papel', async () => {
    const tok = await idTokenFor('google', { sub: `g-${run}`, email: gEmail, email_verified: true, name: 'Outro Nome' })
    await loginWithGoogle(tok)
    const list = await docs<{ fullName: string }>('users', ['email', '==', gEmail])
    expect(list).toHaveLength(1)
    expect(list[0]!.fullName).toBe('Gi Google')
  })

  it('recusa token de outro provedor e token inválido', async () => {
    await registerUser({ fullName: 'Senha Pessoa', email: pEmail, password: 'senha-forte-123' })
    const pwd = await idTokenFor('senha', { email: pEmail, password: 'senha-forte-123' })
    await expect(loginWithGoogle(pwd)).rejects.toMatchObject({ code: 'NAO_AUTENTICADO' })
    await expect(loginWithGoogle('nao-e-um-token')).rejects.toMatchObject({ code: 'NAO_AUTENTICADO' })
    // A entrada por senha continua valendo para a mesma conta.
    await expect(login(pEmail, 'senha-forte-123')).resolves.toHaveProperty('token')
  })
})
