import {tokens} from './lote.js'
const main=document.querySelector('main')
const modelo=main.querySelector('article')
modelo.remove()
const inicial=main.querySelector('#aviso')
const resumo=document.createElement('div')
resumo.className='resumo'
resumo.setAttribute('role','status')
main.append(resumo)
const feitas=new Set()
function montar(token,index,total){
  const bloco=document.createElement('div')
  const aviso=inicial.cloneNode(true)
  aviso.removeAttribute('id')
  const article=modelo.cloneNode(true)
  const el=s=>s==='#aviso'?aviso:s==='article'?article:article.querySelector(s.startsWith('#')?'[data-campo="'+s.slice(1)+'"]':s)
  article.querySelectorAll('[id]').forEach(node=>{
    node.dataset.campo=node.id
    node.id+='-'+index
  })
  article.querySelector('label').htmlFor='nota-'+index
  if(total>1){
    const num=document.createElement('h2')
    num.textContent='Conteúdo '+(index+1)+' de '+total
    bloco.append(num)
  }
  bloco.append(aviso,article)
  main.append(bloco)
  function respondido(){
    feitas.add(index)
    if(total>1) resumo.textContent=feitas.size===total?'Tudo revisado. Obrigado!':feitas.size+' de '+total+' respondidos'
  }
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
      if (d.estado!=='Aguardando aprovação') respondido()
      if (d.estado==='Aprovado') {
        el('#galeria').replaceChildren()
        el('article').hidden=true
        el('#aviso').hidden=false
        el('#aviso').textContent=(el('h1').textContent?el('h1').textContent+' · ':'')+'Conteúdo aprovado. Obrigado! A prévia foi encerrada.'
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
          if(m.video) {
            media.preload='none'
            media.addEventListener('play',()=>document.querySelectorAll('video').forEach(v=>{if(v!==media)v.pause()}))
          }else media.loading='lazy'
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
  return carregar()
}
async function iniciar(){
  const lista=await tokens(location.hash.slice(1))
  inicial.remove()
  if(lista.length>1)resumo.textContent='Revise cada conteúdo · 0 de '+lista.length+' respondidos'
  let proximo=0
  async function carregarFila(){
    while(proximo<lista.length){
      const i=proximo++
      await montar(lista[i],i,lista.length)
    }
  }
  await Promise.all(Array.from({length:Math.min(3,lista.length)},carregarFila))
}
window.addEventListener('hashchange',()=>location.reload())
iniciar().catch(e=>{inicial.textContent=e.message;main.prepend(inicial)})
