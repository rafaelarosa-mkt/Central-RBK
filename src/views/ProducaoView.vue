<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ChevronLeft, ChevronRight, FileText, Paperclip, Plus } from 'lucide-vue-next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { periodoProducao, pertencePeriodo, rotuloPeriodo, dataValida, semCiclo, pendenteAnterior, usaCiclo } from '@/lib/ciclos'
import { NativeSelect } from '@/components/ui/native-select'
import ClientDot from '@/components/app/ClientDot.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import EmptyClientes from '@/components/app/EmptyClientes.vue'
import DemandasExtras from '@/components/app/DemandasExtras.vue'
import { COLSUB, LBL, STATUS, fmtD, fmtMes, pad, prog, todayStr, type Item, type Status } from '@/lib/domain'
import { ativos, clientesPorId, db, itens, mesAtual, dataProducao } from '@/lib/store'
import { abrir, salvar } from '@/lib/ui'

const route = useRoute(); const router = useRouter()
const extras = computed(() => route.query.area === 'extras')
const selecionarArea = (extra: boolean) => router.replace({ query: { ...route.query, area: extra ? 'extras' : undefined } })
const fCli = computed({
  get: () => (route.query.cliente as string) || '',
  set: v => router.replace({ query: { ...route.query, cliente: v || undefined } }),
})
const fTipo = computed({
  get: () => (route.query.tipo as string) || '',
  set: v => router.replace({ query: { ...route.query, tipo: v || undefined } }),
})

const modo = ref('periodo')
const cicloHistorico = ref('')
const historico = computed(() => [...new Map(itens.value.filter(i => i.clientId === fCli.value && i.cicloInicio && i.cicloFim).map(i => [i.cicloInicio + '|' + i.cicloFim, { inicio: i.cicloInicio!, fim: i.cicloFim!, tipo: 'contrato' as const }])).entries()].sort(([a], [b]) => b.localeCompare(a)))
watch([fCli, dataProducao], () => { cicloHistorico.value = '' })
const referencia = computed(() => dataValida(dataProducao.value) ? dataProducao.value : todayStr())
const periodos = computed(() => Object.fromEntries(ativos.value.map(c => [c.id, c.id === fCli.value && usaCiclo(c) && cicloHistorico.value ? historico.value.find(([chave]) => chave === cicloHistorico.value)?.[1] || periodoProducao(c, referencia.value) : periodoProducao(c, referencia.value)])))
const clientesFiltrados = computed(() => ativos.value.filter(c => !fCli.value || c.id === fCli.value))
const semVinculo = computed(() => itens.value.filter(i => (!fCli.value || i.clientId === fCli.value) && semCiclo(i, clientesPorId.value[i.clientId])).length)
const lista = computed(() => itens.value.filter(i => {
  const c = clientesPorId.value[i.clientId], p = periodos.value[i.clientId]
  if (!c || !p || (fCli.value && i.clientId !== fCli.value) || (fTipo.value && (i.tipo || 'video') !== fTipo.value)) return false
  return modo.value === 'semCiclo' ? semCiclo(i, c) : modo.value === 'pendentes' ? pendenteAnterior(i, c, p) : pertencePeriodo(i, c, p)
}))
const ord = (a: Item, b: Item) => (a.dataGravacao || a.dataPost || '9').localeCompare(b.dataGravacao || b.dataPost || '9') || (a.titulo || '').localeCompare(b.titulo || '')
const colunas = computed(() => STATUS.map((s, ix) => ({ s, ix, itens: lista.value.filter(i => (i.status || 'roteiro') === s).sort(ord) })))
const sel = computed(() => (fCli.value ? clientesPorId.value[fCli.value] : undefined))
const resumo = computed(() => (sel.value ? prog(sel.value, '', itens.value, i => pertencePeriodo(i, sel.value!, periodos.value[sel.value!.id])) : null))

const tp = (i: Item) => (i.tipo === 'post' ? 'post' : 'video') as 'post' | 'video'
const movendo = reactive(new Set<string>())
async function mover(i: Item, d: number) {
  if (movendo.has(i.id)) return
  const ix = Math.max(0, Math.min(4, STATUS.indexOf(i.status || 'roteiro') + d))
  const s = STATUS[ix] as Status
  if (s === (i.status || 'roteiro')) return
  movendo.add(i.id)
  try {
    await salvar(() => db.atualizar('itens', i.id, { status: s, atualizado: Date.now() }), `Movido para ${LBL[tp(i)][s]}`)
  } finally { movendo.delete(i.id) }
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <PageHeader titulo="Produção" :sub="extras ? 'Organize pedidos especiais e entregas fora do contrato.' : 'Conteúdos organizados pelo período de cada cliente.'">
      <Button v-if="!extras" @click="abrir({ tipo: 'item', clientId: fCli || undefined })"><Plus />Novo conteúdo</Button>
    </PageHeader>

    <nav class="bg-secondary flex w-fit gap-1 rounded-xl p-1" aria-label="Área de produção">
      <Button :variant="extras ? 'ghost' : 'default'" :aria-pressed="!extras" @click="selecionarArea(false)">Conteúdos do plano</Button>
      <Button :variant="extras ? 'default' : 'ghost'" :aria-pressed="extras" @click="selecionarArea(true)">Demandas extras</Button>
    </nav>
    <DemandasExtras v-if="extras" />
    <EmptyClientes v-else-if="!ativos.length" />
    <template v-else>
      <div class="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4">
        <label class="grid gap-1 text-sm">Data de referência da produção<Input v-model="dataProducao" type="date" aria-label="Data de referência da produção" /></label>
        <Button variant="outline" @click="dataProducao = todayStr(); cicloHistorico = ''; modo = 'periodo'">Ciclos atuais</Button>
        <p class="text-xs text-muted-foreground">Escolha uma data anterior para consultar o histórico. Este filtro só muda a produção.</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <NativeSelect v-model="fCli" class="w-full sm:w-64" aria-label="Filtrar cliente">
          <option value="">Todos os clientes</option>
          <option v-for="c in ativos" :key="c.id" :value="c.id">{{ c.nome }}</option>
        </NativeSelect>
        <NativeSelect v-model="fTipo" class="w-full sm:w-44" aria-label="Filtrar tipo">
          <option value="">Vídeos e posts</option>
          <option value="video">Só vídeos</option>
          <option value="post">Só posts</option>
        </NativeSelect>
      </div>

      <label v-if="sel && usaCiclo(sel) && historico.length" class="grid gap-1 text-sm">Histórico de ciclos do cliente<NativeSelect v-model="cicloHistorico"><option value="">Período da data selecionada</option><option v-for="[chave, periodo] in historico" :key="chave" :value="chave">{{ rotuloPeriodo(periodo) }}</option></NativeSelect></label>
      <div class="flex flex-wrap gap-2" aria-label="Conteúdos por período">
        <Button :variant="modo === 'periodo' ? 'default' : 'outline'" @click="modo = 'periodo'">Período selecionado</Button>
        <Button :variant="modo === 'pendentes' ? 'default' : 'outline'" @click="modo = 'pendentes'">Pendências anteriores</Button>
        <Button :variant="modo === 'semCiclo' ? 'default' : 'outline'" @click="modo = 'semCiclo'">Sem ciclo definido ({{ semVinculo }})</Button>
      </div>
      <p v-if="semVinculo" class="rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm">{{ semVinculo }} conteúdo(s) aguardam escolha do ciclo. Abra o cartão em “Sem ciclo definido”, selecione o período correto e salve.</p>
      <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <button v-for="c in clientesFiltrados" :key="c.id" class="rounded-xl border bg-card p-3 text-left text-sm" @click="fCli = c.id">
          <b>{{ c.nome }}</b><span class="block text-muted-foreground">{{ rotuloPeriodo(periodos[c.id]) }}</span>
          <span v-if="usaCiclo(c) && periodos[c.id].fim <= new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10) && periodos[c.id].fim >= todayStr()" class="text-warning">Ciclo termina em breve</span>
        </button>
      </div>
      <Card v-if="sel && resumo" class="flex-row flex-wrap items-center gap-x-5 gap-y-2 px-5 py-4">
        <span class="flex items-center gap-2 font-semibold"><ClientDot :cliente="sel" :size="12" />{{ sel.nome }}</span>
        <span class="text-sm tabular">Conteúdos do plano <b>{{ resumo.usados }}/{{ resumo.meta }}</b></span>
        <span class="text-sm text-muted-foreground">{{ resumo.posts }} posts · {{ resumo.videos }} vídeos</span>
        <Badge :variant="resumo.excedentes ? 'danger' : 'muted'">{{ resumo.excedentes ? resumo.excedentes + ' acima do plano' : resumo.restantes + ' disponíveis' }}</Badge>
        <Badge variant="muted">{{ resumo.rot }} aguardando gravação</Badge>
        <Badge variant="info">{{ resumo.aProg }} a programar</Badge>
      </Card>

      <div class="-mx-4 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0">
        <div class="grid min-w-[1180px] grid-cols-5 gap-3 xl:min-w-0">
          <section v-for="col in colunas" :key="col.s" class="bg-secondary/70 flex min-h-48 flex-col gap-2 rounded-xl p-2.5">
            <header class="flex items-baseline justify-between px-1 pb-1">
              <div><h2 class="text-[15px] font-bold">{{ LBL.video[col.s] }}</h2><p class="text-muted-foreground text-[11.5px]">{{ COLSUB[col.s] }}</p></div>
              <span class="text-muted-foreground text-sm font-semibold tabular">{{ col.itens.length }}</span>
            </header>
            <article v-for="i in col.itens" :key="i.id" v-memo="[i, clientesPorId[i.clientId], movendo.has(i.id), col.ix]" :aria-busy="movendo.has(i.id)" tabindex="0"
              class="bg-card hover:border-muted-foreground/40 flex cursor-pointer flex-col gap-2 rounded-lg border p-3 shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              @click="!movendo.has(i.id) && abrir({ tipo: 'item', item: i })" @keydown.enter.self="!movendo.has(i.id) && abrir({ tipo: 'item', item: i })">
              <div class="text-muted-foreground flex items-center gap-1.5 text-xs font-semibold"><ClientDot :cliente="clientesPorId[i.clientId]" :size="8" /><span class="truncate">{{ clientesPorId[i.clientId]?.nome || 'Cliente removido' }}</span></div>
              <span class="text-xs text-muted-foreground">{{ usaCiclo(clientesPorId[i.clientId]) ? (i.cicloInicio && i.cicloFim ? rotuloPeriodo({ inicio: i.cicloInicio, fim: i.cicloFim, tipo: 'contrato' }) : 'Sem ciclo definido') : fmtMes(i.mes) }}</span>
              <p class="leading-snug font-semibold break-words">{{ i.titulo || 'Sem título' }}</p>
              <div class="flex flex-wrap gap-1">
                <Badge variant="muted">{{ tp(i) === 'post' ? 'Post' : 'Vídeo' }}<template v-if="tp(i) === 'post' && col.ix < 3"> · {{ LBL.post[col.s] }}</template></Badge>
                <Badge v-if="i.roteiro" variant="outline"><FileText />roteiro</Badge>
                <Badge v-if="(i.anexos || []).length" variant="outline"><Paperclip />{{ i.anexos!.length }}</Badge>
                <Badge v-if="i.dataGravacao && col.ix < 1" variant="outline">grava {{ fmtD(i.dataGravacao) }}</Badge>
                <Badge v-if="i.dataPost && col.ix >= 2" variant="outline">posta {{ fmtD(i.dataPost) }}</Badge>
              </div>
              <p v-if="movendo.has(i.id)" class="text-xs text-muted-foreground" role="status">Salvando etapa…</p>
              <div class="mt-0.5 flex flex-wrap gap-1.5" @click.stop>
                <Button v-if="col.ix > 0" variant="ghost" size="sm" class="grow px-1.5" :disabled="movendo.has(i.id)" :aria-label="`Voltar para ${LBL[tp(i)][STATUS[col.ix - 1]]}`" @click="mover(i, -1)"><ChevronLeft />{{ LBL[tp(i)][STATUS[col.ix - 1]] }}</Button>
                <Button v-if="col.ix < 4" variant="outline" size="sm" class="grow px-1.5" :disabled="movendo.has(i.id)" :aria-label="`Avançar para ${LBL[tp(i)][STATUS[col.ix + 1]]}`" @click="mover(i, 1)">{{ LBL[tp(i)][STATUS[col.ix + 1]] }}<ChevronRight /></Button>
              </div>
            </article>
            <p v-if="!col.itens.length" class="text-muted-foreground py-6 text-center text-sm">Vazio</p>
          </section>
        </div>
      </div>
    </template>
  </div>
</template>
