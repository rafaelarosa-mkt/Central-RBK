import test from 'node:test'
import assert from 'node:assert/strict'
import {tokens,hash} from '../portal/lote.js'

const segredo='9'.repeat(64)
test('o link individual anterior continua válido',async()=>{
 assert.deepEqual(await tokens(segredo),[segredo])
})
test('um link gera decisões independentes e estáveis para 6 e 20 cartões',async()=>{
 for(const n of [6,20]){
  const link='lote-'+n+'-'+segredo
  const lote=await tokens(link)
  assert.equal(new Set(lote).size,n)
  assert.deepEqual(await tokens(link),lote)
  assert.ok(lote.every(t=>/^[a-f0-9]{64}$/.test(t)&&t!==segredo))
  assert.equal(new Set(await Promise.all(lote.map(hash))).size,n)
 }
})
test('link inválido não dispara consultas em lote',async()=>{
 for(const f of ['lote-1-','lote-21-','lote-2000-','lote--2-'])await assert.rejects(tokens(f+segredo))
})
