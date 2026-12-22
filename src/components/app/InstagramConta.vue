<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { session } from '@/lib/store'
const props=defineProps<{ cliente:string }>()
const usuario=ref(''), link=ref(''), ativo=ref(false)
async function conferir(){
  const {data,error}=await supabase!.from('rbk_ig_contas').select('usuario,validade').eq('cliente',props.cliente).maybeSingle()
  if(error) return
  ativo.value=true
  usuario.value=data?'@'+data.usuario+(Date.parse(data.validade)<Date.now()?' · Reconectar':''):''
}
onMounted(conferir)
async function conectar(){
  try{
    const res=await fetch('/api/instagram?acao=conectar',{method:'POST',headers:{Authorization:'Bearer '+session.value?.access_token,'Content-Type':'application/json'},body:JSON.stringify({cliente:props.cliente})})
    if(!res.ok) throw Error()
    link.value=(await res.json()).url
    await navigator.clipboard.writeText(link.value)
    toast.success('Link de conexão copiado. Válido por 15 minutos.')
  }catch{toast.error(link.value?'Copie o link abaixo.':'Não foi possível iniciar a conexão com a Meta.')}
}
</script>
<template>
<section v-if="ativo" class="grid gap-2 rounded-xl border p-4 text-sm sm:col-span-2">
  <strong>Instagram · {{ usuario || 'Sem conexão' }}</strong>
  <p>Envie o link somente ao responsável pela conta profissional. A autorização permite publicar conteúdos aprovados. Confira o perfil antes de agendar.</p>
  <div class="flex flex-wrap gap-2">
    <Button type="button" variant="outline" @click="conectar">Copiar link de conexão</Button>
    <Button type="button" variant="ghost" @click="conferir">Verificar conexão</Button>
  </div>
  <input v-if="link" readonly :value="link" aria-label="Link temporário do Instagram" class="min-w-0 w-full rounded border p-2" @focus="($event.target as HTMLInputElement).select()">
</section>
</template>
