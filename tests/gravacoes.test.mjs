import { test } from 'node:test'
import assert from 'node:assert/strict'
import { criarGravador } from '../src/lib/gravacoes.ts'
const adiar = () => { let resolve, reject; const promise = new Promise((ok, erro) => { resolve = ok; reject = erro }); return { promise, resolve, reject } }
function ambiente() {
  const dados = new Map([['itens/a', { status: 'roteiro' }], ['pagamentos/b', { pago: false, valor: 100 }]])
  const pendentes = new Set()
  let contexto = 0
  return { dados, pendentes, trocar: () => { contexto++; dados.clear(); pendentes.clear() }, gravar: criarGravador({
    ler: (c, id) => dados.get(`${c}/${id}`),
    aplicar: (c, id, valor) => valor === undefined ? dados.delete(`${c}/${id}`) : dados.set(`${c}/${id}`, valor),
    contexto: () => contexto, pendentes,
  }) }
}
test('card responde antes da rede e só confirma depois do banco', async () => {
  const a = ambiente(), rede = adiar()
  let confirmou = false
  const tarefa = a.gravar([{ colecao: 'itens', id: 'a', dados: { status: 'gravado' } }], () => rede.promise).then(() => { confirmou = true })
  assert.equal(a.dados.get('itens/a').status, 'gravado')
  assert.equal(a.pendentes.size, 1)
  await Promise.resolve()
  assert.equal(confirmou, false)
  rede.resolve(); await tarefa
  assert.equal(confirmou, true)
  assert.equal(a.pendentes.size, 0)
})
test('falha financeira devolve valor anterior e permite tentar novamente', async () => {
  const a = ambiente()
  await assert.rejects(a.gravar([{ colecao: 'pagamentos', id: 'b', dados: { pago: true, valor: 200 } }], async () => { throw Error('offline') }))
  assert.deepEqual(a.dados.get('pagamentos/b'), { pago: false, valor: 100 })
  assert.equal(a.pendentes.size, 0)
})
test('não duplica gravação pendente e permite editar outro registro', async () => {
  const a = ambiente(), rede = adiar()
  const primeira = a.gravar([{ colecao: 'itens', id: 'a', dados: { status: 'gravado' } }], () => rede.promise)
  await assert.rejects(a.gravar([{ colecao: 'itens', id: 'a', dados: { status: 'publicado' } }], async () => assert.fail('não deve gravar')), /ainda está sendo salvo/)
  await a.gravar([{ colecao: 'pagamentos', id: 'b', dados: { pago: true } }], async () => {})
  rede.resolve(); await primeira
})
test('falha de lote reverte todas as parcelas e remove novos registros', async () => {
  const a = ambiente()
  await assert.rejects(a.gravar([{ colecao: 'pagamentos', id: 'b', dados: { pago: true } }, { colecao: 'pagamentos', id: 'nova', dados: { valor: 50 } }], async () => { throw Error('RLS') }))
  assert.equal(a.dados.has('pagamentos/nova'), false)
  assert.equal(a.dados.get('pagamentos/b').pago, false)
  assert.equal(a.pendentes.size, 0)
})
test('rollback não apaga alteração remota mais recente nem dados após trocar usuário', async () => {
  const a = ambiente(), rede = adiar()
  const primeira = a.gravar([{ colecao: 'itens', id: 'a', dados: { status: 'gravado' } }], () => rede.promise)
  a.dados.set('itens/a', { status: 'publicado' })
  rede.reject(Error('offline')); await assert.rejects(primeira)
  assert.equal(a.dados.get('itens/a').status, 'publicado')
  const rede2 = adiar()
  const segunda = a.gravar([{ colecao: 'itens', id: 'a', dados: { status: 'editado' } }], () => rede2.promise)
  a.trocar()
  a.dados.set('itens/a', { status: 'outro usuário' })
  rede2.reject(Error('offline')); await assert.rejects(segunda)
  assert.equal(a.dados.get('itens/a').status, 'outro usuário')
})
