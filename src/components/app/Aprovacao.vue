<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { consultar, portal, respostas } from '@/lib/aprovacoes'
import type { Item } from '@/lib/domain'

const props = defineProps<{ item:Item; alterado:boolean }>()
const resposta = computed(() => respostas.value[props.item.id])
const legenda = ref<string>()
const arquivosFinais = ref<File[]>([])
const link = ref('')
const ocupado = ref(false)
onMounted(consultar)
function selecionar(e:Event) {
  arquivosFinais.value = Array.from((e.target as HTMLInputElement).files || [])
}
async function gerar() {
  const lista = arquivosFinais.value
  if (!lista.length || lista.length>10 || lista.some(f=>!['image/jpeg','image/png','image/webp','video/mp4'].includes(f.type) || f.size>52428800)) {
    toast.error('Selecione de 1 a 10 imagens ou vídeos de até 50 MB cada.')
    return
  }
  if (resposta.value && !confirm('Substituir a versão anterior e encerrar o link antigo?')) return
  ocupado.value=true
  link.value=''
  const item=props.item
  const texto=legenda.value ?? resposta.value?.legenda ?? ''
  try {
    const destino=new URL(portal!)
    if(destino.protocol!=='https:' || destino.origin===location.origin) throw Error()
    const caminhos:string[]=[]
    for(const f of lista) {
      const path='vitrine/'+crypto.randomUUID()+'.'+f.type.split('/')[1]
      const {error}=await supabase!.storage.from('anexos').upload(path,f,{contentType:f.type})
      if(error) throw error
      caminhos.push(path)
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
      comentario:'', respondido:null, consultas:0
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
      <Button v-if="resposta.estado !== 'Revogado'" type="button" variant="outline" @click="revogar">Revogar link</Button>
    </template>
    <p v-if="alterado">Salve as mudanças no cartão e abra novamente para gerar a prévia.</p>
    <template v-else>
      <p>O cliente verá o título, a data prevista, a legenda e os arquivos selecionados abaixo. O roteiro fica privado.</p>
      <textarea class="rounded-md border bg-background p-3" aria-label="Legenda da postagem" placeholder="Legenda da postagem" maxlength="5000" :value="legenda ?? resposta?.legenda ?? ''" @input="legenda=($event.target as HTMLTextAreaElement).value" />
      <input aria-label="Arquivos finais" type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4" class="w-full min-w-0" @change="selecionar">
      <small>Até 10 arquivos JPG, PNG, WebP ou MP4 de até 50 MB cada. Quem tiver o link poderá responder uma vez em até 47 horas.</small>
      <small>Guarde os originais. As cópias da vitrine são excluídas após a aprovação ou 48 horas do envio, o que acontecer primeiro.</small>
      <Button type="button" @click="gerar">{{ ocupado ? 'Aguarde…' : 'Gerar link de aprovação' }}</Button>
      <template v-if="link">
        <input readonly :value="link" aria-label="Link privado" class="min-w-0 rounded border p-2" @focus="($event.target as HTMLInputElement).select()">
        <Button type="button" variant="outline" @click="copiar">Copiar link para o WhatsApp</Button>
        <small>Copie antes de fechar. Para recuperar o acesso, gere outro link.</small>
      </template>
    </template>
  </fieldset>
</template>
