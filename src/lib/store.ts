// Estado compartilhado da Central, sincronizado com o Supabase em tempo real.
import { computed, reactive, ref, shallowReactive } from 'vue'
import type { Session } from '@supabase/supabase-js'
import { supabase, configurado } from './supabase'
import type { Cliente, ContaPagar, Evento, Item, Pagamento } from './domain'
import { ymNow } from './domain'
import { aplicarRegistro, criarListaEstavel, criarFiltroEstavel } from './sincronizacao'
import { criarGravador } from './gravacoes'
import type { DemandaExtra } from './extras'
import type { Visita } from './visitas'

const TABELA = 'RBK DADOS'

type Colecao = 'clients' | 'itens' | 'pagamentos' | 'agenda'
const COLECOES: Colecao[] = ['clients', 'itens', 'pagamentos', 'agenda']

// Writes replace complete rows. Track row changes without proxying nested JSON.
const novaColecao = () => shallowReactive<Record<string, Record<string, unknown>>>({})
const cache = shallowReactive<Record<Colecao, ReturnType<typeof novaColecao>>>({
  clients: novaColecao(), itens: novaColecao(), pagamentos: novaColecao(), agenda: novaColecao(),
})

export const session = ref<Session | null>(null)
export const authPronto = ref(false)
export const carregado = ref(false)
export const erroDados = ref('')
export const mesAtual = ref(ymNow())

const lista = <T>(col: Colecao) => {
  const montar = criarListaEstavel<T>()
  return computed(() => montar(cache[col]))
}

export const clientes = lista<Cliente>('clients')
const registrosProducao = lista<Item>('itens')
const filtrarPlano = criarFiltroEstavel<Item>(i => i.tipoRegistro !== 'demanda_extra' && i.tipoRegistro !== 'visita')
const filtrarExtras = criarFiltroEstavel<Item>(i => i.tipoRegistro === 'demanda_extra')
const filtrarVisitas = criarFiltroEstavel<Item>(i => i.tipoRegistro === 'visita')
export const itens = computed(() => filtrarPlano(registrosProducao.value))
export const itensMes = computed(() => itens.value.filter(i => i.mes === mesAtual.value))
export const itensPorClienteMes = computed(() => {
  const grupos = new Map<string, Item[]>()
  for (const item of itensMes.value) {
    const grupo = grupos.get(item.clientId)
    if (grupo) grupo.push(item)
    else grupos.set(item.clientId, [item])
  }
  return grupos
})
export const demandasExtras = computed(() => filtrarExtras(registrosProducao.value) as unknown as DemandaExtra[])
export const visitas = computed(() => filtrarVisitas(registrosProducao.value) as unknown as Visita[])
export const agenda = lista<Evento>('agenda')
// Payables share the existing financial collection with an explicit discriminator.
// Keep them out of client receipts while retaining backup, RLS and realtime support.
const registrosFinanceiros = lista<ContaPagar & Pagamento>('pagamentos')
const filtrarContas = criarFiltroEstavel<ContaPagar & Pagamento>(d => d.tipoRegistro === 'conta_pagar')
const filtrarRecebimentos = criarFiltroEstavel<ContaPagar & Pagamento>(d => d.tipoRegistro !== 'conta_pagar')
const recebimentos = computed(() => filtrarRecebimentos(registrosFinanceiros.value))
export const pagamentos = computed(() => Object.fromEntries(recebimentos.value.map(d => [d.id, d])) as Record<string, Pagamento>)
export const contasPagar = computed(() => filtrarContas(registrosFinanceiros.value))
export const ativos = computed(() =>
  clientes.value.filter(c => c.ativo !== false).sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR')))
export const clientesPorId = computed(() => Object.fromEntries(clientes.value.map(c => [c.id, c])) as Record<string, Cliente>)

let contextoDados = 0
export const gravacoesPendentes = reactive(new Set<string>())
const revisoes = new Map<string, number>()
function aplicarLocal(col: Colecao, id: string, dados: Record<string, unknown> | undefined) {
  const chave = col + '/' + id
  revisoes.set(chave, (revisoes.get(chave) || 0) + 1)
  if (dados === undefined) delete cache[col][id]
  else aplicarRegistro(cache[col], id, dados)
}
const executarGravacao = criarGravador({
  ler: (col, id) => cache[col as Colecao][id],
  aplicar: (col, id, dados) => aplicarLocal(col as Colecao, id, dados),
  contexto: () => contextoDados,
  pendentes: gravacoesPendentes,
})
const novoId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36)

async function carregar(col: Colecao) {
  const usuario = session.value?.user.id
  const contexto = contextoDados
  const versoes = new Map(revisoes)
  const pendentes = new Set(gravacoesPendentes)
  const { data, error } = await supabase!.from(TABELA).select('id,dados').eq('colecao', col).limit(20000)
  if (error) throw error
  if (session.value?.user.id !== usuario || contexto !== contextoDados) return
  const m: Record<string, Record<string, unknown>> = {}
  for (const r of data) m[r.id] = r.dados
  for (const id of new Set([...Object.keys(cache[col]), ...Object.keys(m)])) {
    const chave = col + '/' + id
    if (pendentes.has(chave) || gravacoesPendentes.has(chave) || versoes.get(chave) !== revisoes.get(chave)) continue
    if (m[id]) aplicarRegistro(cache[col], id, m[id])
    else delete cache[col][id]
  }
}

let ultimaAtualizacao = 0
let atualizacao: Promise<void> | undefined
let usuarioAtualizacao: string | undefined
export function carregarTudo(): Promise<void> {
  const usuario = session.value?.user.id
  if (atualizacao && usuarioAtualizacao === usuario) return atualizacao
  usuarioAtualizacao = usuario
  const tarefa = atualizarTudo()
  atualizacao = tarefa
  void tarefa.finally(() => { if (atualizacao === tarefa) atualizacao = undefined })
  return tarefa
}
async function atualizarTudo() {
  const usuario = session.value?.user.id
  try {
    erroDados.value = ''
    await Promise.all(COLECOES.map(carregar))
    if (session.value?.user.id !== usuario) return
    ultimaAtualizacao = Date.now()
    carregado.value = true
  } catch {
    if (session.value?.user.id !== usuario) return
    erroDados.value = 'Não foi possível carregar os dados. Verifique a internet e recarregue a página.'
  }
}

let ouvindo = false
function ouvirMudancas() {
  if (ouvindo || !supabase) return
  ouvindo = true
  supabase.channel('registros-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: TABELA }, (p: any) => {
      if (p.eventType === 'DELETE') {
        void carregarTudo()
        return
      }
      const row = p.new
      const col = row?.colecao as Colecao
      if (!col || !(col in cache)) return
      if (session.value) aplicarLocal(col, row.id, row.dados)
    })
    .subscribe()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && session.value && Date.now() - ultimaAtualizacao > 30000) void carregarTudo()
  })
}

async function gravarLote(col: Colecao, registros: { id: string; dados: Record<string, unknown> }[]) {
  if (!registros.length) return
  if (!session.value) throw new Error('Sessão encerrada. Entre novamente.')
  // Snapshot mutable forms before starting the request.
  const rows = registros.map(({ id, dados }) => ({ colecao: col, id, dados: JSON.parse(JSON.stringify(dados)), atualizado: new Date().toISOString() }))
  await executarGravacao(rows, async () => {
    const { error } = await supabase!.from(TABELA).upsert(rows, { onConflict: 'colecao,id' })
    if (error) throw error
  })
}
const gravar = (col: Colecao, id: string, dados: Record<string, unknown>) => gravarLote(col, [{ id, dados }])

export const db = {
  salvarLote: gravarLote,
  criarLote: (col: Colecao, dados: Record<string, unknown>[]) => db.salvarLote(col, dados.map(d => ({ id: novoId(), dados: d }))),
  criar: (col: Colecao, dados: Record<string, unknown>) => gravar(col, novoId(), dados),
  salvar: (col: Colecao, id: string, dados: Record<string, unknown>) => gravar(col, id, dados),
  atualizar: (col: Colecao, id: string, parcial: Record<string, unknown>) => gravar(col, id, { ...(cache[col][id] || {}), ...parcial }),
  async apagar(col: Colecao, id: string) {
    if (gravacoesPendentes.has(col + '/' + id)) throw new Error('Este registro ainda está sendo salvo. Aguarde a confirmação.')
    const contexto = contextoDados
    const { error } = await supabase!.from(TABELA).delete().match({ colecao: col, id })
    if (error) throw error
    if (contexto === contextoDados) aplicarLocal(col, id, undefined)
  },
  exportar: () => JSON.parse(JSON.stringify(cache)),
  async restaurar(dados: Record<string, Record<string, Record<string, unknown>>>) {
    const rows: { colecao: string; id: string; dados: unknown; atualizado: string }[] = []
    for (const [col, docs] of Object.entries(dados || {})) {
      if (!COLECOES.includes(col as Colecao)) continue
      for (const [id, d] of Object.entries(docs || {})) rows.push({ colecao: col, id, dados: d, atualizado: new Date().toISOString() })
    }
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await supabase!.from(TABELA).upsert(rows.slice(i, i + 200), { onConflict: 'colecao,id' })
      if (error) throw error
    }
    await carregarTudo()
    return rows.length
  },
}

export const arquivos = {
  async enviar(f: File) {
    const nome = f.name.normalize('NFD').replace(/[^\w.\-]+/g, '_')
    const path = `${Date.now()}-${nome}`
    const { error } = await supabase!.storage.from('anexos').upload(path, f, { contentType: f.type || undefined })
    if (error) throw error
    return path
  },
  async abrir(path: string) {
    const w = window.open('', '_blank')
    const { data } = await supabase!.storage.from('anexos').createSignedUrl(path, 600)
    if (data && w) w.location.href = data.signedUrl
    else { w?.close(); throw new Error('falhou') }
  },
}

let authIniciada = false
export function iniciarAuth() {
  if (authIniciada) return
  authIniciada = true
  if (!configurado || !supabase) { authPronto.value = true; return }

  // INITIAL_SESSION restaura o login salvo antes de liberar a tela.
  supabase.auth.onAuthStateChange((evento, atual) => {
    const anterior = session.value
    session.value = atual
    authPronto.value = true

    if (!atual || anterior?.user.id !== atual.user.id) {
      contextoDados++
      gravacoesPendentes.clear()
      revisoes.clear()
      carregado.value = false
      erroDados.value = ''
      COLECOES.forEach(col => (cache[col] = novaColecao()))
    }

    const autorizado = atual?.user.app_metadata.central_rbk === true
    if (autorizado && (evento === 'INITIAL_SESSION'
      || anterior?.user.id !== atual.user.id
      || anterior?.user.app_metadata.central_rbk !== true)) {
      setTimeout(() => {
        if (session.value?.user.id !== atual.user.id) return
        ouvirMudancas()
        void carregarTudo()
      }, 0)
    }
  })
}
