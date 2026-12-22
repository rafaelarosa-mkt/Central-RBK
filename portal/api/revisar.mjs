export default async function revisar(req,res) {
  res.setHeader('Cache-Control','no-store')
  const { token, decisao = null, nota = '' } = req.body || {}
  if (req.method !== 'POST' || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)
    || typeof nota !== 'string' || nota.length > 1500
    || (decisao !== null && !['Aprovado','Ajustes solicitados','Reprovado'].includes(decisao))
    || (decisao && decisao !== 'Aprovado' && !nota.trim())) return res.status(400).json(null)
  try {
    const rpc = await fetch(process.env.SUPABASE_URL + '/rest/v1/rpc/rbk_revisar', {
      method:'POST', headers:{apikey:process.env.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({token,decisao,nota}), signal:AbortSignal.timeout(12000)
    })
    if (!rpc.ok) throw Error()
    const data = await rpc.json()
    if (!data) return res.status(404).json(null)
    if (data.estado==='Aprovado') return res.status(200).json({estado:data.estado,midias:[]})
    const {titulo,legenda,estado,midias,data:dia} = data
    const agenda=data.agenda ? {usuario:data.agenda.usuario,quando:data.agenda.quando} : undefined
    return res.status(200).json({titulo,legenda,estado,midias,data:dia,agenda})
  } catch {return res.status(503).json(null)}
}
