import { shallowRef, watch } from 'vue'
import { session } from './store'
import { supabase } from './supabase'

export const portal = import.meta.env.VITE_PORTAL_APROVACAO as string | undefined
export const instagramAtivo = import.meta.env.VITE_INSTAGRAM === 'true'
type Resposta = { item:string; estado:string; comentario:string; expira:string; respondido:string; legenda:string; fase?:string; ig?:{quando:string;usuario:string} }
export const respostas = shallowRef<Record<string,Resposta>>({})
let rodada = 0
watch(() => session.value?.user.id, () => { rodada++; respostas.value = {} })
export async function consultar() {
  if (!portal || !supabase || !session.value) return
  const atual = ++rodada
  const {data,error} = await supabase.from('rbk_aprovacoes').select('item,estado,comentario,expira,respondido,legenda'+(instagramAtivo?',fase,ig':'')).returns<Resposta[]>()
  if (atual !== rodada || error) return
  respostas.value = Object.fromEntries(data.map(r => [r.item, {
    ...r, estado: r.estado === 'Aguardando aprovação' && Date.parse(r.expira) <= Date.now() ? 'Link vencido' : r.estado
  }]))
}
