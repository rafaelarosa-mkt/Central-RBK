export const hex = bytes => Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
export const hash = async value => hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))))
export async function tokens(fragment) {
  if (/^[a-f0-9]{64}$/.test(fragment)) return [fragment]
  const m = /^lote-(\d{1,2})-([a-f0-9]{64})$/.exec(fragment)
  if (!m || +m[1]<2 || +m[1]>20) throw Error('Link inválido. Peça um novo link à equipe.')
  return Promise.all(Array.from({length:+m[1]},(_,i)=>hash('rbk-v1:'+m[2]+':'+i)))
}
