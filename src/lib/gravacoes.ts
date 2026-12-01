import { dadosIguais } from './sincronizacao.ts'

type Dados = Record<string, unknown>
export interface Alteracao { colecao: string; id: string; dados: Dados }

// One in-flight operation per record; unrelated cards remain usable.
export function criarGravador(opcoes: {
  ler: (colecao: string, id: string) => Dados | undefined
  aplicar: (colecao: string, id: string, dados: Dados | undefined) => void
  contexto: () => number
  pendentes: Set<string>
}) {
  return async (registros: Alteracao[], persistir: () => Promise<void>) => {
    const chaves = registros.map(r => `${r.colecao}/${r.id}`)
    if (chaves.some(c => opcoes.pendentes.has(c))) throw new Error('Este registro ainda está sendo salvo. Aguarde a confirmação.')
    const contexto = opcoes.contexto()
    const anteriores = registros.map(r => opcoes.ler(r.colecao, r.id))
    chaves.forEach(c => opcoes.pendentes.add(c))
    try {
      registros.forEach(r => opcoes.aplicar(r.colecao, r.id, r.dados))
      await persistir()
    } catch (erro) {
      if (contexto === opcoes.contexto()) registros.forEach((r, i) => {
        // A realtime update from another session must not be rolled back.
        if (dadosIguais(opcoes.ler(r.colecao, r.id), r.dados)) opcoes.aplicar(r.colecao, r.id, anteriores[i])
      })
      throw erro
    } finally {
      if (contexto === opcoes.contexto()) chaves.forEach(c => opcoes.pendentes.delete(c))
    }
  }
}
