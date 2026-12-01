import { test } from 'node:test'
import assert from 'node:assert/strict'
import { conteudosMensais, prog } from '../src/lib/domain.ts'

const cliente = { id: 'c1', nome: 'Cliente', conteudosMes: 12 }
const mes = '2026-11'
const item = (id, tipo = 'post', extra = {}) => ({ id, clientId: 'c1', mes, tipo, status: 'roteiro', ...extra })

test('post e vídeo descontam da mesma cota de 12 desde o cadastro', () => {
  assert.equal(prog(cliente, mes, []).restantes, 12)
  assert.equal(prog(cliente, mes, [item('1')]).restantes, 11)
  const p = prog(cliente, mes, [item('1'), item('2', 'video')])
  assert.equal(p.meta, 12)
  assert.equal(p.usados, 2)
  assert.equal(p.restantes, 10)
  assert.equal(p.posts, 1)
  assert.equal(p.videos, 1)
})

test('mudar etapa ou tipo não consome novamente; excluir ou mudar mês libera a vaga', () => {
  const itens = [item('1'), item('2', 'video')]
  itens[0].status = 'publicado'
  itens[1].tipo = 'post'
  assert.equal(prog(cliente, mes, itens).usados, 2)
  assert.equal(prog(cliente, mes, itens).pub, 1)
  itens[0].mes = '2026-12'
  assert.equal(prog(cliente, mes, itens).restantes, 11)
  itens.pop()
  assert.equal(prog(cliente, mes, itens).restantes, 12)
})

test('exclui extras, visitas, outros clientes e outros meses', () => {
  const p = prog(cliente, mes, [item('1'), item('2', 'post', { tipoRegistro: 'demanda_extra' }), item('3', 'video', { tipoRegistro: 'visita' }), item('4', 'post', { clientId: 'outro' }), item('5', 'post', { mes: '2026-12' })])
  assert.equal(p.usados, 1)
  assert.equal(p.restantes, 11)
})

test('cota antiga duplicada não soma posts e vídeos; total explícito prevalece, inclusive zero', () => {
  assert.equal(conteudosMensais({ videosMes: 12, postsMes: 12 }), 12)
  assert.equal(conteudosMensais({ videosMes: 12, postsMes: 4 }), 12)
  assert.equal(conteudosMensais({ postsMes: 8 }), 8)
  assert.equal(conteudosMensais({ conteudosMes: 10, videosMes: 12, postsMes: 12 }), 10)
  assert.equal(conteudosMensais({ conteudosMes: 0, videosMes: 12 }), 0)
  assert.equal(conteudosMensais({}), 0)
})

test('lote misto de 12 esgota o plano; excedente não produz saldo negativo', () => {
  const itens = Array.from({ length: 12 }, (_, i) => item(String(i), i % 2 ? 'video' : 'post'))
  assert.equal(prog(cliente, mes, itens).restantes, 0)
  assert.equal(prog(cliente, mes, itens).excedentes, 0)
  itens.push(item('13'))
  assert.equal(prog(cliente, mes, itens).restantes, 0)
  assert.equal(prog(cliente, mes, itens).excedentes, 1)
})
