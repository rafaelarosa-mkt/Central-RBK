import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto'
export function proteger(text,key){
 const iv=randomBytes(12), cipher=createCipheriv('aes-256-gcm',Buffer.from(key,'hex'),iv)
 return Buffer.concat([iv,cipher.update(text,'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64')
}
export function abrir(text,key){
 const b=Buffer.from(text,'base64'), cipher=createDecipheriv('aes-256-gcm',Buffer.from(key,'hex'),b.subarray(0,12))
 cipher.setAuthTag(b.subarray(-16))
 return Buffer.concat([cipher.update(b.subarray(12,-16)),cipher.final()]).toString()
}
export async function json(url,opts={}){
 const r=await fetch(url,{...opts,signal:AbortSignal.timeout(12000)})
 if(!r.ok) throw Error('Meta indisponível')
 const data=await r.json()
 if(data.error) throw Error('Falha na Meta')
 return data
}
export function graph(token,version){
 if(!/^v\d+\.0$/.test(version)) throw Error('Versão inválida')
 return (path,body)=>json('https://graph.instagram.com/'+version+'/'+path,{
   headers:{Authorization:'Bearer '+token},...(body?{method:'POST',body:new URLSearchParams(body)}:{})
 })
}
export function caminhos(r,base){
 return r.midias.map(m=>{
   const u=new URL(m.url), prefix='/storage/v1/object/sign/anexos/vitrine/'
   if(u.origin!==base || !u.pathname.startsWith(prefix)) throw Error('Origem inválida')
   const nome=u.pathname.slice(prefix.length)
   if(!/^[a-f0-9-]{36}\.(jpeg|mp4)$/.test(nome) || m.video!==nome.endsWith('.mp4')) throw Error('Formato inválido')
   return 'instagram/'+nome
 })
}
export async function etapa(r,api,urls,agora=Date.now()){
 const hora=Date.parse(r.ig.quando), p=r.processamento||{}, album=urls.length>1
 if(!Number.isFinite(hora)||agora>hora+15*60000) return {fase:'Horário vencido'}
 const criar=async dados=>{
   const {id}=await api(r.ig.conta+'/media',dados)
   if(!id) throw Error('Sem contêiner')
   return id
 }
 if(!p.ids){
   const ids=await Promise.all(urls.map((url,i)=>criar({
     ...(r.midias[i].video?{media_type:album?'VIDEO':'REELS',video_url:url}:{image_url:url}),
     ...(album?{is_carousel_item:'true'}:{caption:r.legenda})
   })))
   return {fase:'Preparando',processamento:{ids}}
 }
 const status=await Promise.all((p.pai?[p.pai]:p.ids).map(id=>api(id+'?fields=status_code')))
 if(status.some(x=>['ERROR','EXPIRED','PUBLISHED'].includes(x.status_code))) return {fase:'Verificar na Meta'}
 if(status.some(x=>x.status_code!=='FINISHED')) return null
 if(album&&!p.pai) return {fase:'Preparando',processamento:{...p,pai:await criar({media_type:'CAROUSEL',children:p.ids.join(','),caption:r.legenda})}}
 if(agora<hora) return null
 return {enviar:p.pai||p.ids[0]}
}
export async function fila(db,env){
 const bucket=db.storage.from('anexos')
 const {data:rows,error}=await db.from('rbk_aprovacoes').select('*').not('ig','is',null)
 if(error) throw error
 const manter=new Set()
 for(const r of rows){
   if(['Aguardando aprovação','Agendado','Preparando','Enviando'].includes(r.fase)
      && (r.estado==='Aprovado'||Date.parse(r.expira)>Date.now())){
     for(const path of caminhos(r,env.VITE_SUPABASE_URL)) manter.add(path)
   }
 }
 const {data:files}=await bucket.list('instagram',{limit:1000,sortBy:{column:'created_at',order:'asc'}})
 const remover=(files||[]).filter(f=>/^[a-f0-9-]{36}\.(jpeg|mp4)$/.test(f.name)&&!manter.has('instagram/'+f.name)&&Date.parse(f.created_at)<Date.now()-3600000)
 if(remover.length) await bucket.remove(remover.map(f=>'instagram/'+f.name))
 const {data:contas}=await db.from('rbk_ig_contas').select('*')
 if(!contas) throw Error()
 for(const c of contas){
   if(Date.parse(c.validade)>Date.now() && Date.parse(c.validade)<Date.now()+864000000){
     try{
       const t=await json('https://graph.instagram.com/refresh_access_token?'+new URLSearchParams({grant_type:'ig_refresh_token',access_token:abrir(c.segredo,env.IG_KEY)}))
       await db.from('rbk_ig_contas').update({segredo:proteger(t.access_token,env.IG_KEY),validade:new Date(Date.now()+t.expires_in*1000).toISOString()}).eq('segredo',c.segredo)
     }catch{ /* tentar novamente na próxima execução */ }
   }
 }
 const tarefas=rows.filter(r=>r.estado==='Aprovado'&&['Agendado','Preparando'].includes(r.fase)&&Date.parse(r.ig.quando)<=Date.now()+300000)
 await Promise.allSettled(tarefas.map(async r=>{
   const editar=patch=>db.from('rbk_aprovacoes').update(patch).eq('chave',r.chave).eq('estado','Aprovado').eq('fase',r.fase).select('item').single()
   const conta=contas.find(c=>c.cliente===r.cliente&&c.conta===r.ig.conta&&Date.parse(c.validade)>Date.now())
   const {data:card}=await db.from('RBK DADOS').select('dados').eq('colecao','itens').eq('id',r.item).single()
   const {data:cliente}=await db.from('RBK DADOS').select('dados').eq('colecao','clients').eq('id',r.cliente).single()
   if(!conta||!cliente||cliente.dados.ativo===false||!card||card.dados.status==='publicado'||card.dados.clientId!==r.cliente||card.dados.dataPost!==r.dia)
     return editar({fase:'Conferir conta ou cartão'})
   const api=graph(abrir(conta.segredo,env.IG_KEY),env.IG_VERSION)
   const paths=caminhos(r,env.VITE_SUPABASE_URL)
   let step
   try{
     const urls=await Promise.all(paths.map(async path=>{
       const {data}=await bucket.createSignedUrl(path,3600)
       return data.signedUrl
     }))
     step=await etapa(r,api,urls)
   }catch{return editar({fase:'Erro na preparação'})}
   if(!step) return
   if(!step.enviar) return editar(step)
   // Nunca repetir media_publish quando a confirmação da Meta for incerta.
   if(!(await editar({fase:'Enviando'})).data) return
   try{
     const {id}=await api(conta.conta+'/media_publish',{creation_id:step.enviar})
     if(!id) throw Error()
     const {error}=await db.rpc('rbk_ig_finalizar',{versao:r.chave,postagem:id})
     if(error) throw error
     await bucket.remove(paths)
   }catch{
     await db.from('rbk_aprovacoes').update({fase:'Verificar na Meta'}).eq('chave',r.chave).eq('fase','Enviando')
   }
 }))
}
