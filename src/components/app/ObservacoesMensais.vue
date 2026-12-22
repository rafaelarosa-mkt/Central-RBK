<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import Field from './Field.vue'
import { fmtMes, ymNow, type Cliente } from '@/lib/domain'
import { clientesPorId, db } from '@/lib/store'
import { salvar } from '@/lib/ui'

const props = defineProps<{ cliente: Cliente }>()
const mes = ref(ymNow())
const observacao = computed(() => props.cliente.observacoesMensais?.[mes.value] ?? '')
const texto = ref(observacao.value)
const gravando = ref(false)
const mesValido = computed(() => /^\d{4}-(0[1-9]|1[0-2])$/.test(mes.value))
watch([mes, observacao], ([mesNovo, nota], [mesAnterior, notaAnterior]) => {
  if (mesNovo !== mesAnterior || texto.value === notaAnterior) texto.value = nota
})

async function enviar() {
  if (gravando.value || !mesValido.value || texto.value.trim() === observacao.value) return
  const cliente = clientesPorId.value[props.cliente.id]
  if (!cliente) return
  const observacoesMensais = { ...cliente.observacoesMensais }
  const nota = texto.value.trim()
  if (nota) observacoesMensais[mes.value] = nota
  else delete observacoesMensais[mes.value]
  gravando.value = true
  try {
    const ok = await salvar(() => db.atualizar('clients', cliente.id, { observacoesMensais }), 'Observações do mês salvas')
    if (ok) texto.value = nota
  } finally {
    gravando.value = false
  }
}
</script>

<template>
  <details class="min-w-0 border-t pt-3">
    <summary class="cursor-pointer text-sm font-semibold">Observações do mês</summary>
    <form class="mt-3 grid min-w-0 gap-3" @submit.prevent="enviar">
      <Field label="Mês de referência" :for="`obs-mes-${cliente.id}`">
        <Input :id="`obs-mes-${cliente.id}`" v-model="mes" type="month" :disabled="gravando" required />
      </Field>
      <Field :label="mesValido ? `Observações de ${fmtMes(mes)}` : 'Observações'" :for="`obs-texto-${cliente.id}`">
        <Textarea :id="`obs-texto-${cliente.id}`" v-model="texto" rows="4" :disabled="gravando || !mesValido" />
      </Field>
      <Button type="submit" size="sm" class="justify-self-start" :disabled="gravando || !mesValido || texto.trim() === observacao">
        {{ gravando ? 'Salvando…' : 'Salvar observações' }}
      </Button>
    </form>
  </details>
</template>
