import {createClient} from '@supabase/supabase-js'
import {fila,graph,json,proteger} from '../server/instagram.mjs'
const redirect_uri='https://central-rbk.vercel.app/api/instagram'
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Referrer-Policy','no-referrer')
 const env=process.env, acao=req.query.acao
 if(!env.IG_APP_ID||!env.IG_APP_SECRET||!env.IG_VERSION||!env.SUPABASE_SERVICE_ROLE_KEY||!/^([a-f0-9]{64})$/.test(env.IG_KEY||'')) return res.status(503).send('Conexão da Meta ainda não configurada.')
 const db=createClient(env.VITE_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
 try{
   if(req.method==='POST' && acao==='conectar'){
     const {data:{user}}=await db.auth.getUser((req.headers.authorization||'').replace(/^Bearer /,''))
     if(user?.app_metadata?.central_rbk!==true) return res.status(403).end()
     const cliente=req.body.cliente
     if(typeof cliente!=='string') return res.status(400).end()
     const {data:c}=await db.from('RBK DADOS').select('id').eq('colecao','clients').eq('id',cliente).single()
     if(!c) return res.status(404).end()
     const {data}=await db.from('rbk_ig_tickets').insert({cliente,validade:new Date(Date.now()+900000).toISOString()}).select('chave').single()
     const query=new URLSearchParams({client_id:env.IG_APP_ID,redirect_uri,response_type:'code',scope:'instagram_business_basic,instagram_business_content_publish',state:data.chave,force_authentication:'1',enable_fb_login:'0'})
     return res.json({url:'https://www.instagram.com/oauth/authorize?'+query})
   }
   const worker=acao==='fila'&&req.method==='POST'
   if(!worker && (req.method!=='GET'||typeof req.query.code!=='string')) return res.status(400).send('Autorização não concluída.')
   const chave=worker?req.body?.ticket:req.query.state
   if(typeof chave!=='string'||!uuid.test(chave)) return res.status(403).end()
   let q=db.from('rbk_ig_tickets').delete().eq('chave',chave).gt('validade',new Date().toISOString())
   const {data}=await (worker?q.is('cliente',null):q.not('cliente','is',null)).select('cliente').single()
   if(!data) return res.status(403).send('Link vencido. Solicite uma nova conexão.')
   if(worker){await fila(db,env);return res.status(204).end()}
   const short=await json('https://api.instagram.com/oauth/access_token',{method:'POST',body:new URLSearchParams({client_id:env.IG_APP_ID,client_secret:env.IG_APP_SECRET,grant_type:'authorization_code',redirect_uri,code:req.query.code})})
   const t=await json('https://graph.instagram.com/access_token?'+new URLSearchParams({grant_type:'ig_exchange_token',client_secret:env.IG_APP_SECRET,access_token:short.access_token}))
   const me=await graph(t.access_token,env.IG_VERSION)('me?fields=user_id,username')
   if(!me.user_id||!me.username||!t.expires_in) throw Error()
   const {error}=await db.from('rbk_ig_contas').upsert({cliente:data.cliente,conta:String(me.user_id),usuario:me.username,segredo:proteger(t.access_token,env.IG_KEY),validade:new Date(Date.now()+t.expires_in*1000).toISOString()})
   if(error) throw error
   return res.status(200).send('Instagram conectado. Você pode fechar esta página.')
 }catch{return res.status(502).send('Não foi possível concluir. Confira a configuração da conta profissional.')}
}
