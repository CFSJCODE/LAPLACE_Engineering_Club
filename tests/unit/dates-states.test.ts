import { describe, it, expect } from 'vitest'
import { businessToday, checkBookableDate, upcomingBookableDates, isIsoDate } from '@/domain/dates'
import { canTransition } from '@/domain/states'
import { minimumPlanFor } from '@/domain/plans'

describe('data comercial em America/Sao_Paulo', () => {
  it('23h30 de domingo em BH ainda é domingo, embora já seja segunda em UTC', () => {
    const instant = new Date('2026-12-14T02:30:00Z') // 13/12 23h30 em BH (UTC-3)
    expect(businessToday(instant)).toBe('2026-12-13')
  })

  it('não aceita datas passadas, fins de semana nem o dia após o fechamento', () => {
    const mondayMorning = new Date('2026-12-14T12:00:00Z') // 09h00 BH
    expect(checkBookableDate('2026-12-11', mondayMorning)).toMatchObject({ ok: false, reason: 'passado' })
    expect(checkBookableDate('2026-12-19', mondayMorning)).toMatchObject({ ok: false, reason: 'fechado' })
    expect(checkBookableDate('2026-12-14', mondayMorning)).toEqual({ ok: true })
    const mondayEvening = new Date('2026-12-14T21:30:00Z') // 18h30 BH
    expect(checkBookableDate('2026-12-14', mondayEvening)).toMatchObject({ ok: false, reason: 'encerrado_hoje' })
  })

  it('respeita o horizonte de reservas', () => {
    const now = new Date('2026-12-14T12:00:00Z')
    expect(checkBookableDate('2027-03-01', now)).toMatchObject({ ok: false, reason: 'alem_do_horizonte' })
  })

  it('lista apenas dias úteis futuros', () => {
    const dates = upcomingBookableDates(new Date('2026-12-18T22:00:00Z'), 3) // sexta 19h BH
    expect(dates).toEqual(['2026-12-21', '2026-12-22', '2026-12-23'])
  })

  it('valida formato de data', () => {
    expect(isIsoDate('2026-02-30')).toBe(false)
    expect(isIsoDate('2026-12-14')).toBe(true)
  })
})

describe('máquinas de estado', () => {
  it('reserva expirada não volta a confirmada', () => {
    expect(canTransition('reserva', 'aguardando_pagamento', 'confirmada')).toBe(true)
    expect(canTransition('reserva', 'expirada', 'confirmada')).toBe(false)
  })
  it('cobrança expirada só pode ir para conciliação', () => {
    expect(canTransition('cobranca', 'expirada', 'paga')).toBe(false)
    expect(canTransition('cobranca', 'expirada', 'em_conciliacao')).toBe(true)
  })
  it('visita só encerra depois de iniciada', () => {
    expect(canTransition('visita', 'agendada', 'encerrada')).toBe(false)
    expect(canTransition('visita', 'em_andamento', 'encerrada')).toBe(true)
  })
})

describe('filtro por equipamento', () => {
  it('osciloscópio exige Instrumentação; multímetro exige Bancada', () => {
    expect(minimumPlanFor('osciloscopio')).toBe('instrumentacao')
    expect(minimumPlanFor('multimetro')).toBe('bancada')
    expect(minimumPlanFor('workstation')).toBe('projeto')
  })
})
