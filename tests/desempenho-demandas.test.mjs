import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computed, reactive, watchEffect, nextTick } from 'vue'
import { criarFiltroEstavel, criarListaEstavel, aplicarRegistro } from '../src/lib/sincronizacao.ts'

test('alterar uma demanda extra não recalcula consumidores do plano', async () => {
  const cache = reactive({ plano: { tipo: 'plano', status: 'roteiro' }, extra: { tipo: 'extra', status: 'recebido' } })
  const montar = criarListaEstavel()
  const todos = computed(() => montar(cache))
  const selecionar = criarFiltroEstavel(i => i.tipo === 'plano')
  const plano = computed(() => selecionar(todos.value))
  let execucoes = 0
  const parar = watchEffect(() => { plano.value; execucoes++ })
  const antes = plano.value
  aplicarRegistro(cache, 'extra', { tipo: 'extra', status: 'andamento' })
  await nextTick()
  assert.equal(plano.value, antes)
  assert.equal(execucoes, 1)
  aplicarRegistro(cache, 'plano', { tipo: 'plano', status: 'editando' })
  await nextTick()
  assert.equal(execucoes, 2)
  delete cache.plano
  await nextTick()
  assert.equal(plano.value.length, 0)
  parar()
})

test('edição em 10000 demandas mantém os outros 9999 cartões', () => {
  const cache = reactive(Object.fromEntries(Array.from({ length: 10000 }, (_, i) => [String(i), { titulo: `Pedido ${i}`, status: 'recebido' }])))
  const montar = criarListaEstavel()
  const antes = montar(cache)
  aplicarRegistro(cache, '5000', { titulo: 'Pedido atualizado', status: 'andamento' })
  const depois = montar(cache)
  assert.equal(depois.filter((item, i) => item !== antes[i]).length, 1)
})
