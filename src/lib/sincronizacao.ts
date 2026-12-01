export function criarFetchComPrazo(fetchOriginal: typeof fetch, prazoMs = 20000): typeof fetch {
  return async (input, init) => {
    const sinalOriginal = init?.signal ?? (input instanceof Request ? input.signal : undefined)
    const url = input instanceof Request ? input.url : String(input)
    const prazo = AbortSignal.timeout(url.includes('/storage/v1/') ? Math.max(prazoMs, 120000) : prazoMs)
    const signal = sinalOriginal ? AbortSignal.any([sinalOriginal, prazo]) : prazo
    return fetchOriginal(input, { ...init, signal })
  }
}

// Preserve object identity for unchanged rows, including realtime echoes of our own saves.
export function aplicarRegistro(
  registros: Record<string, Record<string, unknown>>,
  id: string,
  dados: Record<string, unknown>,
) {
  if (dadosIguais(registros[id], dados)) return
  registros[id] = dados
}

export function criarListaEstavel<T>() {
  const objetos = new WeakMap<object, T>()
  return (registros: Record<string, Record<string, unknown>>): T[] =>
    Object.entries(registros).map(([id, dados]) => {
      let item = objetos.get(dados)
      if (!item) {
        item = { ...dados, id } as T
        objetos.set(dados, item)
      }
      return item
    })
}

// JSONB may reorder object keys. Compare values without serializing large briefings.
export function dadosIguais(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const ka = Object.keys(a), kb = Object.keys(b)
  if (ka.length !== kb.length) return false
  return ka.every(k => Object.prototype.hasOwnProperty.call(b, k)
    && dadosIguais((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
}

export function criarFiltroEstavel<T>(aceitar: (item: T) => boolean) {
  let anterior: T[] = []
  return (itens: T[]) => {
    const proxima = itens.filter(aceitar)
    if (proxima.length === anterior.length && proxima.every((item, i) => item === anterior[i])) return anterior
    anterior = proxima
    return proxima
  }
}
