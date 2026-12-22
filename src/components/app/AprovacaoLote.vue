<script setup lang="ts">
import { computed, reactive, ref, onMounted } from 'vue'
import { toast } from 'vue-sonner'
import { Layers, Copy } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { consultar, portal, respostas, instagramAtivo } from '@/lib/aprovacoes'
import { supabase } from '@/lib/supabase'
import type { Item } from '@/lib/domain'
import { tokens, hash, hex } from '../../../portal/lote.js'

const props=defineProps<{itens:Item[];cliente:string;nome:string}>()
const aberto=ref(false), progresso=ref(''), link=ref(''), erro=ref('')
const conta=ref<{usuario:string;conta:string;validade:string}>()
const campos=reactive<Record<string,{arquivo?:File;legenda:string;hora:string}>>({})
const disponiveis=computed(()=>props.itens.filter(i=>i.clientId===props.cliente && i.status!=='publicado' && !respostas.value[i.id]))
const selecionados=computed(()=>disponiveis.value.filter(i=>campos[i.id]))
onMounted(async()=>{
  if(!instagramAtivo) return
  const {data}=await supabase!.from('rbk_ig_contas').select('conta,usuario,validade').eq('cliente',props.cliente).maybeSingle()
  if(data) conta.value=data
})
function marcar(id:string){
  if(campos[id]) delete campos[id]
  else campos[id]={legenda:'',hora:''}
}
function arquivo(e:Event,id:string){
  const c=campos[id]
  if(c)c.arquivo=(e.target as HTMLInputElement).files?.[0]
}
async function copiar(){
  try{await navigator.clipboard.writeText(link.value); toast.success('Link do lote copiado')}
  catch{toast.error('Selecione o endereço e copie manualmente.')}
}
async function gerar(){
  erro.value=''
  const grupo=selecionados.value.slice()
  if(progresso.value || grupo.length<2 || grupo.length>20)return
  try {
    const destino=new URL(portal!)
    if(destino.protocol!=='https:'||destino.origin===location.origin)throw Error('Endereço da vitrine inválido.')
    const lote=grupo.map((i,n)=>{
      const {arquivo:f,legenda,hora}=campos[i.id]!
      const nome=i.titulo||'Conteúdo '+(n+1)
      if(!f || !f.size || f.size>52428800 || !['image/jpeg','image/png','image/webp','video/mp4'].includes(f.type))
        throw Error(nome+' — escolha um JPG, PNG, WebP ou MP4 de até 50 MB.')
      let ig=null
      if(hora){
        const quando=Date.parse(i.dataPost+'T'+hora+':00-03:00')
        if(!conta.value || !Number.isFinite(quando)||quando<=Date.now()||quando>=Date.parse(conta.value.validade)||legenda.length>2200||!['image/jpeg','video/mp4'].includes(f.type))
          throw Error(nome+' — confira a data futura, conexão, legenda de até 2.200 caracteres e formato JPG ou MP4.')
        ig={conta:conta.value.conta,usuario:conta.value.usuario,quando:new Date(quando).toISOString()}
      }
      return {item:i.id,cliente:i.clientId,titulo:i.titulo||'',dia:i.dataPost||'',legenda,ig,f}
    })
    const agendados=lote.filter(x=>x.ig).length
    if(agendados&&!confirm('Publicar automaticamente '+agendados+' conteúdo(s) em @'+conta.value?.usuario+' após a aprovação de cada um?'))return
    progresso.value='Preparando lote…'
    const fragmento='lote-'+lote.length+'-'+hex(crypto.getRandomValues(new Uint8Array(32)))
    const chaves=await tokens(fragmento)
    const storage=supabase!.storage.from('anexos')
    const rows=[]
    for(const [n,{f,ig,...dados}] of lote.entries()){
      progresso.value='Enviando '+(n+1)+' de '+lote.length+' · '+f.name
      const path='vitrine/'+crypto.randomUUID()+'.'+f.type.split('/')[1]
      if((await storage.upload(path,f,{contentType:f.type})).error)throw Error('Falha ao enviar '+f.name+'. Confira a conexão.')
      if(ig && (await storage.copy(path,path.replace('vitrine/','instagram/'))).error)throw Error('Falha ao preparar a cópia do Instagram.')
      const {data,error}=await storage.createSignedUrl(path,172800)
      if(error)throw Error('Não foi possível preparar a prévia.')
      rows.push({...dados,ig,chave:await hash(chaves[n]!),midias:[{url:data.signedUrl,video:f.type==='video/mp4'}]})
    }
    progresso.value='Salvando prévias…'
    const {error}=await supabase!.from('rbk_aprovacoes').insert(rows)
    if(error)throw Error('Não foi possível salvar o lote. Confira se algum cartão já tem uma aprovação.')
    link.value=destino.origin+'/#'+fragmento
    for(const id of Object.keys(campos))delete campos[id]
    await consultar()
  }catch(e){erro.value=e instanceof Error?e.message:'Não foi possível gerar o link.'}
  finally{progresso.value=''}
}
</script>
<template>
<div class="w-full">
  <Button variant="outline" type="button" :aria-expanded="aberto" @click="aberto=!aberto"><Layers />Aprovação em lote</Button>
  <section v-if="aberto" class="mt-3 grid gap-4 rounded-2xl border bg-card p-4 text-sm shadow-sm sm:p-6">
    <div><h2 class="text-lg font-bold">{{ nome }} · Aprovação em lote</h2>
      <p class="text-muted-foreground">Um link com 2 a 20 conteúdos. O cliente responde a cada cartão separadamente.</p>
    </div>
    <div v-if="link" class="grid gap-3 rounded-xl bg-secondary p-4">
      <strong>Link pronto · copie antes de sair</strong>
      <input :value="link" readonly aria-label="Link do lote" class="min-w-0 w-full rounded border bg-background p-2" @focus="($event.target as HTMLInputElement).select()">
      <Button @click="copiar"><Copy />Copiar link para o WhatsApp</Button>
      <Button variant="outline" @click="link=''">Preparar outro lote</Button>
    </div>
    <fieldset v-else :disabled="!!progresso" class="grid min-w-0 gap-3">
      <p class="text-xs text-muted-foreground">Só aparecem cartões sem aprovação anterior e ainda não publicados. Para revisar uma nova versão, abra o cartão individual.</p>
      <p v-if="!disponiveis.length">Nenhum cartão disponível neste filtro.</p>
      <div v-for="i in disponiveis" :key="i.id" class="grid min-w-0 gap-3 rounded-xl border p-3" :class="campos[i.id]?'border-primary bg-accent/40':''">
        <label class="flex cursor-pointer items-center gap-3 font-semibold">
          <input type="checkbox" :checked="!!campos[i.id]" :disabled="!campos[i.id] && selecionados.length>=20" @change="marcar(i.id)">
          {{ i.titulo || (i.tipo==='post'?'Post':'Vídeo') }} · {{ i.dataPost?.split('-').reverse().join('/') || 'Sem data' }}
        </label>
        <template v-if="campos[i.id]">
          <input type="file" :aria-label="'Arquivo de '+i.titulo" accept="video/mp4,image/jpeg,image/png,image/webp" class="min-w-0 w-full" @change="arquivo($event,i.id)">
          <textarea v-model="campos[i.id]!.legenda" :aria-label="'Legenda de '+i.titulo" class="rounded-lg border bg-background p-3" rows="2" maxlength="5000" placeholder="Legenda para aprovação"></textarea>
          <label v-if="conta && i.dataPost">Publicar em @{{ conta.usuario }} após aprovação · horário de Brasília (opcional) <input v-model="campos[i.id]!.hora" type="time" class="rounded border p-1"></label>
        </template>
      </div>
      <small>Um arquivo por cartão, até 50 MB. O link vale por 47 horas. Guarde os originais. Cada prévia é removida após aprovação ou 48 horas do envio. Agendamentos usam uma cópia separada.</small>
      <p v-if="erro" role="alert" class="text-destructive">{{ erro }}</p>
      <Button type="button" :disabled="selecionados.length<2 || !!progresso" @click="gerar">{{ progresso || 'Gerar link único · '+selecionados.length+' selecionados' }}</Button>
    </fieldset>
  </section>
</div>
</template>
