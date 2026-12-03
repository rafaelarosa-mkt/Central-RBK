import type { Cliente, Item } from './domain'
export interface PeriodoProducao { inicio: string; fim: string; tipo: 'mensal' | 'contrato' }
export const dataValida = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d
export const usaCiclo = (c?: Cliente) => c?.periodoProducao === 'contrato' && dataValida(c.inicioContrato || '')
const iso = (d: Date) => d.toISOString().slice(0, 10)
const limite = (ano: number, mes: number, dia: number) => new Date(Date.UTC(ano, mes, Math.min(dia, new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate())))
export function periodoProducao(c: Cliente, referencia: string): PeriodoProducao {
  if (!dataValida(referencia)) throw new Error('Escolha uma data válida para a produção.')
  const [ano, mes] = referencia.split('-').map(Number)
  if (!usaCiclo(c)) return { inicio: `${referencia.slice(0, 7)}-01`, fim: iso(new Date(Date.UTC(ano, mes, 0))), tipo: 'mensal' }
  const inicio = c.inicioContrato!
  const dia = Number(inicio.slice(8))
  if (referencia < inicio) return { inicio, fim: iso(new Date(+limite(Number(inicio.slice(0, 4)), Number(inicio.slice(5, 7)), dia) - 86400000)), tipo: 'contrato' }
  let m = mes - 1
  if (referencia < iso(limite(ano, m, dia))) m--
  return { inicio: iso(limite(ano, m, dia)), fim: iso(new Date(+limite(ano, m + 1, dia) - 86400000)), tipo: 'contrato' }
}
export function pertencePeriodo(i: Item, c: Cliente, p: PeriodoProducao) {
  if (i.clientId !== c.id || i.tipoRegistro === 'visita' || i.tipoRegistro === 'demanda_extra') return false
  return p.tipo === 'contrato' ? i.cicloInicio === p.inicio && i.cicloFim === p.fim : i.mes === p.inicio.slice(0, 7)
}
export function semCiclo(i: Item, c?: Cliente) { return usaCiclo(c) && (!dataValida(i.cicloInicio || '') || !dataValida(i.cicloFim || '')) }
export function pendenteAnterior(i: Item, c: Cliente, p: PeriodoProducao) {
  return i.clientId === c.id && i.status !== 'publicado' && !semCiclo(i, c)
    && (p.tipo === 'contrato' ? (i.cicloFim || '') < p.inicio : i.mes < p.inicio.slice(0, 7))
}
export const rotuloPeriodo = (p: PeriodoProducao) => `${p.inicio.split('-').reverse().join('/')} → ${p.fim.split('-').reverse().join('/')}`

/** Navigate from interval boundaries so short months retain the contract anchor. */
export function deslocarPeriodo(c: Cliente, p: PeriodoProducao, direcao: -1 | 1): PeriodoProducao {
  const referencia = iso(new Date(Date.parse(direcao === 1 ? p.fim : p.inicio) + direcao * 86400000))
  return periodoProducao(c, referencia)
}
