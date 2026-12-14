// Sem o guarda 'server-only' para poder ser usado pelos scripts de carga (node:crypto já impede uso no navegador).
// As senhas ficam no Firebase Auth; aqui só restam a política de senha e os tokens de uso único.
import { randomBytes, createHash } from 'node:crypto'

export function newToken(): string {
  return randomBytes(32).toString('base64url')
}

export function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export const PASSWORD_MIN = 10

export function passwordProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN) return `Use pelo menos ${PASSWORD_MIN} caracteres.`
  if (password.length > 200) return 'Senha longa demais.'
  if (!/[A-Za-zÀ-ÿ]/.test(password) || !/\d/.test(password)) return 'Combine letras e números.'
  return null
}
