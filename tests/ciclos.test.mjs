import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deslocarPeriodo, periodoProducao, pertencePeriodo, pendenteAnterior, semCiclo } from '../src/lib/ciclos.ts'
import { prog, saldoMensal, pagStatus, valoresPagamento, vencData } from '../src/lib/domain.ts'
const c = { id: 'a', nome: 'Cliente', periodoProducao: 'contrato', inicioContrato: '2026-11-15', conteudosMes: 12, valor: 1000, diaPgto: 10 }
const i = { id: '1', clientId: 'a', mes: '2026-11', tipo: 'post', status: 'roteiro', cicloInicio: '2026-11-15', cicloFim: '2026-12-14' }
test('novembro e dezembro compartilham o ciclo até a véspera do aniversário', () => {
  const p = periodoProducao(c, '2026-12-02')
  assert.deepEqual(p, { inicio: '2026-11-15', fim: '2026-12-14', tipo: 'contrato' })
  assert.deepEqual(periodoProducao(c, '2026-12-14'), p)
  assert.equal(periodoProducao(c, '2026-12-15').inicio, '2026-12-15')
  assert.equal(periodoProducao(c, '2026-11-01').inicio, c.inicioContrato)
  const itens = [i, { ...i, id: '2', mes: '2026-12', tipo: 'video' }]
  assert.equal(prog(c, '', itens, x => pertencePeriodo(x, c, p)).restantes, 10)
})
test('publicação atrasada não muda pacote e pendência continua no histórico', () => {
  const atrasado = { ...i, dataPost: '2027-01-20' }
  assert.equal(pertencePeriodo(atrasado, c, periodoProducao(c, '2026-12-02')), true)
  assert.equal(pertencePeriodo(atrasado, c, periodoProducao(c, '2027-01-20')), false)
  assert.equal(pendenteAnterior(atrasado, c, periodoProducao(c, '2027-01-20')), true)
  assert.equal(pendenteAnterior({ ...atrasado, status: 'publicado' }, c, periodoProducao(c, '2027-01-20')), false)
})
test('cadastros antigos exigem vínculo explícito e retorno mensal conserva mês original', () => {
  const antigo = { ...i, cicloInicio: undefined, cicloFim: undefined }
  assert.equal(semCiclo(antigo, c), true)
  assert.equal(pertencePeriodo(antigo, c, periodoProducao(c, '2026-12-02')), false)
  const mensal = { ...c, periodoProducao: 'mensal' }
  assert.equal(pertencePeriodo(i, mensal, periodoProducao(mensal, '2026-11-10')), true)
  assert.equal(pertencePeriodo(i, mensal, periodoProducao(mensal, '2026-12-10')), false)
})
test('finais de mês e anos bissextos não criam lacunas ou datas inválidas', () => {
  for (const inicioContrato of ['2026-01-29', '2026-01-30', '2026-01-31', '2028-01-31']) {
    const cliente = { ...c, inicioContrato }
    for (let t = Date.parse(inicioContrato); t < Date.parse(inicioContrato) + 400 * 86400000; t += 86400000) {
      const data = new Date(t).toISOString().slice(0, 10)
      const p = periodoProducao(cliente, data)
      assert.ok(p.inicio <= data && p.fim >= data)
      const proximo = new Date(Date.parse(p.fim) + 86400000).toISOString().slice(0, 10)
      assert.equal(periodoProducao(cliente, proximo).inicio, proximo)
    }
  }
  assert.equal(periodoProducao({ ...c, inicioContrato: '2028-01-31' }, '2028-02-29').inicio, '2028-02-29')
})
test('financeiro é idêntico com e sem ciclo, inclusive mês e permuta', () => {
  const mensal = { ...c, periodoProducao: 'mensal', valorPermuta: 200 }
  const ciclo = { ...mensal, periodoProducao: 'contrato' }
  const pagamentos = { 'a_2026-12': { pago: true, valor: 800, valorPermuta: 100 } }
  for (const mes of ['2026-11', '2026-12', '2027-01']) {
    assert.deepEqual(saldoMensal([mensal], pagamentos, [], mes), saldoMensal([ciclo], pagamentos, [], mes))
    assert.equal(pagStatus(mensal, mes, pagamentos), pagStatus(ciclo, mes, pagamentos))
    assert.equal(vencData(mensal, mes), vencData(ciclo, mes))
    assert.deepEqual(valoresPagamento(mensal), valoresPagamento(ciclo))
  }
})

test('setas percorrem ciclos sem perder o dia do contrato e respeitam o primeiro ciclo', () => {
  const cliente = { ...c, inicioContrato: '2028-01-31' }
  const janeiro = periodoProducao(cliente, '2028-01-31')
  const fevereiro = deslocarPeriodo(cliente, janeiro, 1)
  assert.equal(fevereiro.inicio, '2028-02-29')
  const marco = deslocarPeriodo(cliente, fevereiro, 1)
  assert.equal(marco.inicio, '2028-03-31')
  assert.deepEqual(deslocarPeriodo(cliente, marco, -1), fevereiro)
  assert.deepEqual(deslocarPeriodo(cliente, janeiro, -1), janeiro)
  const mensal = { ...c, periodoProducao: 'mensal' }
  assert.equal(deslocarPeriodo(mensal, periodoProducao(mensal, '2026-12-10'), 1).inicio, '2027-01-01')
})

test('retorno mensal conta conteúdos pelo mês salvo mesmo com metadados de ciclo', () => {
  const itens = [i, { ...i, id: '2', mes: '2026-12', tipo: 'video' }, { ...i, id: '3', mes: '2026-12', cicloInicio: undefined, cicloFim: undefined }]
  assert.equal(prog(c, '2026-11', itens).usados, 1)
  assert.equal(prog(c, '2026-12', itens).usados, 2)
  assert.equal(prog(c, '2027-01', itens).usados, 0)
})
