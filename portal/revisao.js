const el = s => document.querySelector(s)
const token = location.hash.slice(1)
const form = el('form')
async function carregar(decisao = null) {
  const nota = el('#nota').value.trim()
  el('fieldset').disabled = true
  el('[role=alert]').textContent = ''
  try {
    if (!/^[a-f0-9]{64}$/.test(token)) throw Error('Link inválido. Peça um novo link à equipe.')
    const res = await fetch('/api/revisar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,decisao,nota})})
    if (res.status===404) throw Error('Link encerrado ou já respondido. Atualize a página ou peça uma nova prévia.')
    if (!res.ok) throw Error()
    const d = await res.json()
    if (d.estado==='Aprovado') {
      el('#galeria').replaceChildren()
      el('article').hidden=true
      el('#aviso').hidden=false
      el('#aviso').textContent='Conteúdo aprovado. Obrigado! A prévia foi encerrada.'
      return
    }
    if (!decisao) {
      el('h1').textContent = d.titulo || 'Prévia da postagem'
      el('#legenda').textContent = d.legenda
      if(d.agenda) {
        const quando=new Date(d.agenda.quando).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})
        const aviso=document.createElement('p')
        aviso.textContent='Ao aprovar, você autoriza a publicação automática em @'+d.agenda.usuario+' em '+quando+' (Brasília). Se o horário já passou, a equipe precisará reagendar.'
        form.prepend(aviso)
      }
      el('#data').textContent = (d.data ? 'Publicação prevista em '+d.data.split('-').reverse().join('/') : 'Data a definir') + (d.midias.length>1 ? ' · Deslize para ver os '+d.midias.length+' arquivos' : '')
      for (const m of d.midias) {
        const media = document.createElement(m.video?'video':'img')
        media.controls=true
        media.playsInline=true
        media.alt='Prévia da postagem'
        media.src=m.url
        el('#galeria').append(media)
      }
      el('article').hidden=false
      el('#aviso').hidden=true
    }
    form.hidden = d.estado !== 'Aguardando aprovação'
    if (form.hidden) el('#resultado').textContent = d.estado+' · Resposta registrada. Obrigado!'
  } catch(e) {
    el(decisao?'[role=alert]':'#aviso').textContent = e instanceof TypeError || !e.message ? 'Falha de conexão. Atualize a página para conferir.' : e.message
  } finally {el('fieldset').disabled=false}
}
form.onsubmit=e=>{
  e.preventDefault()
  const escolha=e.submitter?.value
  if(!escolha)return
  if(escolha!=='Aprovado'&&!el('#nota').value.trim()){el('[role=alert]').textContent='Explique no comentário o que precisa mudar.';return}
  if(confirm('Confirmar sua resposta “'+escolha+'”?')) void carregar(escolha)
}
void carregar()
