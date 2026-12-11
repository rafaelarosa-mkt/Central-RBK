import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mesesDoPlano, prog } from '../src/lib/domain.ts'
const c = { id: 'a', conteudosMes: 8 }
const mes = '2026-12'
const criar = (mes, id) => ({ id: String(id), clientId: 'a', mes, tipo: id % 2 ? 'video' : 'post' })
test('dez conteúdos ocupam oito vagas em dezembro e duas em janeiro', () => {
  const itens = mesesDoPlano(c, mes, [], 10).map(criar)
  assert.equal(prog(c, mes, itens).usados, 8)
  assert.equal(prog(c, '2027-01', itens).restantes, 6)
})
test('respeita vagas futuras, ignora extras, visitas e outros clientes', () => {
  const itens = mesesDoPlano(c, mes, [], 15).map(criar)
  for (const tipoRegistro of ['visita','demanda_extra']) itens.push({ ...criar('2027-01', 22), tipoRegistro })
  itens.push({ ...criar('2027-01', 23), clientId: 'b' })
  assert.deepEqual(mesesDoPlano(c, mes, itens, 2), ['2027-01','2027-02'])
  assert.deepEqual(mesesDoPlano(c, mes, itens, 1, '1'), [mes])
  assert.deepEqual(mesesDoPlano({ ...c, conteudosMes: 0 }, mes, itens, 1), [mes])
})
