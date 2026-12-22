import test from 'node:test'
import assert from 'node:assert/strict'
import revisar from '../portal/api/revisar.mjs'
const token='a'.repeat(64)
async function enviar(body) {
  const res={setHeader(){},status(code){this.code=code;return this},json(data){return {code:this.code,data}}}
  return revisar({method:'POST',body},res)
}
test('recusa links inválidos e ajustes sem comentário',async()=>{
  for(const body of [{token:'curto'},{token,decisao:'Pago'},{token,decisao:'Ajustes solicitados',nota:' '},{token,nota:'x'.repeat(1501)}])
    assert.equal((await enviar(body)).code,400)
})
test('somente campos da vitrine são enviados e devolvidos',async t=>{
  let enviado
  t.mock.method(globalThis,'fetch',async (_,init)=>{
    enviado=JSON.parse(init.body)
    return Response.json({estado:'Aprovado',roteiro:'interno',valor:100,cliente:'interno',midias:[{url:'privada'}],titulo:'privado'})
  })
  const r=await enviar({token,decisao:'Aprovado',item:'outro',valor:88})
  assert.deepEqual(enviado,{token,decisao:'Aprovado',nota:''})
  assert.deepEqual(JSON.parse(JSON.stringify(r.data)),{estado:'Aprovado',midias:[]})
})
test('link indisponível não devolve conteúdo',async t=>{
  t.mock.method(globalThis,'fetch',async()=>Response.json(null))
  assert.deepEqual(await enviar({token}),{code:404,data:null})
})
