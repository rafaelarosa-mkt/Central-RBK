import test from 'node:test'
import assert from 'node:assert/strict'
import {proteger,abrir,caminhos,etapa} from '../server/instagram.mjs'
const base='https://exemplo.supabase.co'
const foto={url:base+'/storage/v1/object/sign/anexos/vitrine/'+'a'.repeat(36)+'.jpeg?token=x',video:false}
const hora=Date.now()
const r={ig:{conta:'123',quando:new Date(hora).toISOString()},midias:[foto],legenda:'Legenda aprovada'}
test('token protegido não abre com chave diferente',()=>{
 const key='aa'.repeat(32),valor=proteger('teste',key)
 assert.equal(abrir(valor,key),'teste')
 assert.throws(()=>abrir(valor,'bb'.repeat(32)))
})
test('cópias restritas ao caminho de mídia da vitrine',()=>{
 assert.deepEqual(caminhos(r,base),['instagram/'+'a'.repeat(36)+'.jpeg'])
 assert.throws(()=>caminhos(r,'https://outro.com'))
 assert.throws(()=>caminhos({...r,midias:[{...foto,url:foto.url.replace('vitrine','interno')}]},base))
})
test('foto e reel levam a legenda e só liberam envio no horário',async()=>{
 for(const video of [true,false]){
 const item={...r,midias:[{video}]}
 const api=async(path,body)=>{
   if(body){assert.equal(body.caption,r.legenda);assert.equal(body.media_type,video?'REELS':undefined);return {id:'42'}}
   return {status_code:'FINISHED'}
 }
 Object.assign(item,await etapa(item,api,['url'],hora-1000))
 assert.equal(await etapa(item,api,['url'],hora-1),null)
 assert.deepEqual(await etapa(item,api,['url'],hora),{enviar:'42'})
 assert.equal((await etapa(item,api,['url'],hora+901000)).fase,'Horário vencido')
 }
})
test('carrossel mantém ordem e aguarda processamento da Meta',async()=>{
 const item={...r,midias:[foto,{video:true}]}
 const api=async(path,body)=>{
   if(!body)return {status_code:'FINISHED'}
   if(body.media_type==='CAROUSEL'){assert.equal(body.children,'foto,video');return {id:'pai'}}
   assert.equal(body.is_carousel_item,'true')
   return {id:body.video_url?'video':'foto'}
 }
 const urls=['a','b']
 Object.assign(item,await etapa(item,api,urls,hora))
 assert.equal(await etapa(item,async()=>({status_code:'IN_PROGRESS'}),urls,hora),null)
 Object.assign(item,await etapa(item,api,urls,hora))
 assert.deepEqual(await etapa(item,api,urls,hora),{enviar:'pai'})
})
