<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { consultar, portal, respostas, instagramAtivo } from '@/lib/aprovacoes'
import type { Item } from '@/lib/domain'

const props = defineProps<{ item:Item; alterado:boolean }>()
const resposta = computed(() => respostas.value[props.item.id])
const legenda = ref<string>()
const arquivosFinais = ref<File[]>([])
const link = ref('')
const ocupado = ref(false)
onMounted(consultar)
const agendar=ref(false), hora=ref('')
const conta=ref<{conta:string;usuario:string;validade:string}>()
onMounted(async()=>{
  if(!instagramAtivo) return
  const {data}=await supabase!.from('rbk_ig_contas').select('conta,usuario,validade').eq('cliente',props.item.clientId).maybeSingle()
  if(data) conta.value=data
})
function selecionar(e:Event) {
  arquivosFinais.value = Array.from((e.target as HTMLInputElement).files || [])
}
async function gerar() {
  const lista = arquivosFinais.value
  if (!lista.length || lista.length>10 || lista.some(f=>!['image/jpeg','image/png','image/webp','video/mp4'].includes(f.type) || f.size>52428800)) {
    toast.error('Selecione de 1 a 10 imagens ou vídeos de até 50 MB cada.')
    return
  }
  const texto=legenda.value ?? resposta.value?.legenda ?? ''
  const quando=Date.parse(props.item.dataPost+'T'+hora.value+':00-03:00')
  const ig=agendar.value && conta.value ? {conta:conta.value.conta,usuario:conta.value.usuario,quando:new Date(quando||0).toISOString()} : null
  if(ig){
    if(!hora.value || !Number.isFinite(quando) || quando<=Date.now() || quando>=Date.parse(conta.value!.validade)){
      toast.error('Salve uma data futura no cartão e escolha um horário dentro da validade da conexão.');return
    }
    if(texto.length>2200||lista.some(f=>!['image/jpeg','video/mp4'].includes(f.type))){
      toast.error('Para Instagram use JPG ou MP4 e legenda de até 2.200 caracteres.');return
    }
    if(!confirm('Após aprovação, publicar automaticamente em @'+ig.usuario+' em '+new Date(quando).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+' (Brasília)?'))return
  }
  if (resposta.value && !confirm('Substituir a versão anterior e cancelar o agendamento anterior, se houver?')) return
  ocupado.value=true
  link.value=''
  const item=props.item
  try {
    const destino=new URL(portal!)
    if(destino.protocol!=='https:' || destino.origin===location.origin) throw Error()
    const caminhos:string[]=[]
    for(const f of lista) {
      const path='vitrine/'+crypto.randomUUID()+'.'+f.type.split('/')[1]
      const {error}=await supabase!.storage.from('anexos').upload(path,f,{contentType:f.type})
      if(error) throw error
      caminhos.push(path)
      if(ig){
        const copia=await supabase!.storage.from('anexos').copy(path,path.replace('vitrine/','instagram/'))
        if(copia.error) throw copia.error
      }
    }
    const midias=await Promise.all(caminhos.map(async (path,i)=>{
      const {data,error}=await supabase!.storage.from('anexos').createSignedUrl(path,172800)
      if(error) throw error
      return {url:data.signedUrl,video:lista[i].type==='video/mp4'}
    }))
    const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
    const token=hex(crypto.getRandomValues(new Uint8Array(32)))
    const chave=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))))
    const {error}=await supabase!.from('rbk_aprovacoes').upsert({
      item:item.id, cliente:item.clientId, titulo:item.titulo || '', dia:item.dataPost || '', chave, legenda:texto, midias,
      expira:new Date(Date.now()+47*3600000).toISOString(), estado:'Aguardando aprovação',
      comentario:'', respondido:null, consultas:0, ...(instagramAtivo?{ig}:{})
    })
    if(error) throw error
    link.value=destino.origin+'/#'+token
    await consultar()
  } catch { toast.error('Não foi possível gerar a prévia. Confira a configuração da vitrine e os arquivos.') }
  finally { ocupado.value=false }
}
async function revogar(){
  ocupado.value=true
  try {
    const {error}=await supabase!.from('rbk_aprovacoes').update({estado:'Revogado'}).eq('item',props.item.id).select('item').single()
    if(error) throw error
    link.value=''
    await consultar()
    toast.success('Link revogado')
  } catch {toast.error('Não foi possível confirmar a revogação.')}
  finally {ocupado.value=false}
}
async function copiar(){
  try { await navigator.clipboard.writeText(link.value); toast.success('Link copiado') }
  catch {toast.error('Selecione o link e copie manualmente.')}
}
</script>
<template>
  <fieldset :disabled="ocupado" class="grid min-w-0 gap-3 rounded-xl border bg-secondary/40 p-4 text-sm sm:col-span-2">
    <legend class="px-2 font-semibold">Aprovação do cliente</legend>
    <template v-if="resposta">
      <strong>{{ resposta.estado }} {{ resposta.respondido ? '· '+new Date(resposta.respondido).toLocaleString('pt-BR') : '' }}</strong>
      <p class="whitespace-pre-wrap break-words">{{ resposta.comentario }}</p>
      <p v-if="resposta.ig" role="status">Instagram @{{ resposta.ig.usuario }} · {{ resposta.fase }} · {{ new Date(resposta.ig.quando).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}) }} (Brasília)</p>
      <Button v-if="resposta.estado !== 'Revogado' && !['Publicado','Enviando'].includes(resposta.fase || '')" type="button" variant="outline" @click="revogar">{{ resposta.ig ? 'Revogar e cancelar agendamento' : 'Revogar link' }}</Button>
    </template>
    <p v-if="alterado">Salve as mudanças no cartão e abra novamente para gerar a prévia.</p>
    <template v-else>
      <p>O cliente verá o título, a data prevista, a legenda e os arquivos selecionados abaixo. O roteiro fica privado.</p>
      <textarea class="rounded-md border bg-background p-3" aria-label="Legenda da postagem" placeholder="Legenda da postagem" maxlength="5000" :value="legenda ?? resposta?.legenda ?? ''" @input="legenda=($event.target as HTMLTextAreaElement).value" />
      <input aria-label="Arquivos finais" type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4" class="w-full min-w-0" @change="selecionar">
      <small>Até 10 arquivos JPG, PNG, WebP ou MP4 de até 50 MB cada. Quem tiver o link poderá responder uma vez em até 47 horas.</small>
      <small>Guarde os originais. As cópias da vitrine são excluídas após a aprovação ou 48 horas do envio, o que acontecer primeiro.</small>
      <div v-if="instagramAtivo && item.status!=='publicado'" class="grid gap-2 rounded-lg border bg-background p-3">
        <label v-if="conta"><input type="checkbox" v-model="agendar"> Publicar automaticamente em <b>@{{ conta.usuario }}</b> após aprovação</label>
        <p v-else>Conecte o Instagram no cadastro do cliente para agendar.</p>
        <template v-if="agendar">
          <label>Horário de Brasília · {{ item.dataPost?.split('-').reverse().join('/') || 'Salve a data no cartão' }}
            <input type="time" class="rounded border p-2" v-model="hora">
          </label>
          <small>JPG ou MP4. Guardamos outra cópia para publicação. Se o cliente aprovar depois do horário, será necessário gerar uma nova prévia.</small>
        </template>
      </div>
      <Button type="button" @click="gerar">{{ ocupado ? 'Aguarde…' : 'Gerar link de aprovação' }}</Button>
      <template v-if="link">
        <input readonly :value="link" aria-label="Link privado" class="min-w-0 rounded border p-2" @focus="($event.target as HTMLInputElement).select()">
        <Button type="button" variant="outline" @click="copiar">Copiar link para o WhatsApp</Button>
        <small>Copie antes de fechar. Para recuperar o acesso, gere outro link.</small>
      </template>
    </template>
  </fieldset>
</template>
