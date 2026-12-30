import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { INICIAIS } from '../nucleo/catalogo'
import { canonico, vencedor } from '../nucleo/fusao'
import type { Foto, Produto, Registro, Sincronizavel } from '../nucleo/tipos'

/** Prefixo exclusivo: outros apps do mesmo domínio dividem a origem com este. */
export const NOME_BANCO = 'geladeira27'

export type Loja = 'registros' | 'registros_teste' | 'produtos'
export type ItemDe<L extends Loja> = L extends 'produtos' ? Produto : Registro

interface Pendente {
  chave: string
  loja: Loja
  id: string
  versao: string
}

interface Esquema extends DBSchema {
  registros: { key: string; value: Registro }
  registros_teste: { key: string; value: Registro }
  produtos: { key: string; value: Produto }
  pendentes: { key: string; value: Pendente; indexes: { loja: Loja } }
  meta: { key: string; value: unknown }
  fotos: { key: string; value: Foto; indexes: { enviada: number } }
}

let conexao: Promise<IDBPDatabase<Esquema>> | null = null

export function abrir(): Promise<IDBPDatabase<Esquema>> {
  conexao ??= openDB<Esquema>(NOME_BANCO, 2, {
    async upgrade(db, anterior, _nova, tx) {
      if (anterior < 1) {
        db.createObjectStore('registros', { keyPath: 'id' })
        db.createObjectStore('registros_teste', { keyPath: 'id' })
        db.createObjectStore('produtos', { keyPath: 'id' })
        db.createObjectStore('pendentes', { keyPath: 'chave' }).createIndex('loja', 'loja')
        db.createObjectStore('meta')
      }
      if (anterior < 2) db.createObjectStore('fotos', { keyPath: 'id' }).createIndex('enviada', 'enviada')
      // Só troca o valor inicial que você nunca editou.
      const produtos = tx.objectStore('produtos')
      for (const p of INICIAIS) {
        const atual = await produtos.get(p.id)
        if (!atual || atual.atualizadoEm < p.atualizadoEm) await produtos.put(p)
      }
    },
    blocking() {
      // Outra aba quer atualizar o banco: solta a conexão e reabre no próximo uso.
      void conexao?.then((db) => db.close())
      conexao = null
    },
    terminated() {
      conexao = null
    },
  }).catch((e: unknown) => {
    conexao = null
    throw e
  })
  return conexao
}

export async function fechar(): Promise<void> {
  const c = conexao
  conexao = null
  ;(await c)?.close()
}

const chaveDe = (loja: Loja, id: string) => `${loja}:${id}`

export async function todos<L extends Loja>(loja: L): Promise<ItemDe<L>[]> {
  return (await (await abrir()).getAll(loja)) as ItemDe<L>[]
}

/**
 * Grava itens e a marca de pendência na MESMA transação, com durabilidade
 * estrita: quando a promessa resolve, o registro está no disco e na fila.
 */
export async function gravar<L extends Loja>(loja: L, itens: readonly ItemDe<L>[]): Promise<void> {
  const db = await abrir()
  const tx = db.transaction([loja, 'pendentes'], 'readwrite', { durability: 'strict' })
  const alvo = tx.objectStore(loja)
  const fila = tx.objectStore('pendentes')
  for (const item of itens) {
    void alvo.put(item as never)
    void fila.put({ chave: chaveDe(loja, item.id), loja, id: item.id, versao: item.atualizadoEm })
  }
  await tx.done
}

/** Lê, transforma e grava na mesma transação. Duas abas não se sobrescrevem. */
export async function alterar<L extends Loja>(
  loja: L,
  id: string,
  mudar: (atual: ItemDe<L>) => ItemDe<L>,
): Promise<ItemDe<L> | null> {
  const db = await abrir()
  const tx = db.transaction([loja, 'pendentes'], 'readwrite', { durability: 'strict' })
  const atual = (await tx.objectStore(loja).get(id)) as ItemDe<L> | undefined
  if (!atual) {
    await tx.done
    return null
  }
  const novo = mudar(atual)
  if (novo !== atual) {
    void tx.objectStore(loja).put(novo as never)
    void tx.objectStore('pendentes').put({ chave: chaveDe(loja, id), loja, id, versao: novo.atualizadoEm })
  }
  await tx.done
  return novo
}

/**
 * Traz a versão remota para o aparelho sem perder o que foi gravado
 * enquanto a rede respondia. Devolve o conjunto completo após a fusão.
 */
export async function incorporar<L extends Loja>(loja: L, remotos: readonly ItemDe<L>[], porEnviar = false): Promise<{ itens: ItemDe<L>[]; mudou: boolean }> {
  const db = await abrir()
  const tx = db.transaction<(Loja | 'pendentes')[], 'readwrite'>([loja, 'pendentes'], 'readwrite', { durability: 'strict' })
  const alvo = tx.objectStore(loja)
  const mapa = new Map<string, Sincronizavel>(((await alvo.getAll()) as Sincronizavel[]).map((x) => [x.id, x]))
  let mudou = false
  for (const r of remotos as readonly Sincronizavel[]) {
    const local = mapa.get(r.id)
    const v = local ? vencedor(local, r) : r
    if (!local || (v !== local && canonico(v) !== canonico(local))) {
      void alvo.put(v as never)
      // O que veio de uma cópia em arquivo ainda precisa chegar ao GitHub, se houver.
      if (porEnviar) void tx.objectStore('pendentes').put({ chave: chaveDe(loja, r.id), loja, id: r.id, versao: v.atualizadoEm })
      mapa.set(r.id, v)
      mudou = true
    }
  }
  await tx.done
  return { itens: [...mapa.values()] as ItemDe<L>[], mudou }
}

/**
 * Tira da fila só o que está no aparelho exatamente como a API confirmou.
 * Uma edição feita enquanto a rede respondia continua pendente.
 */
export async function confirmar(loja: Loja, confirmados: readonly Sincronizavel[]): Promise<void> {
  const mapa = new Map(confirmados.map((c) => [c.id, c]))
  const db = await abrir()
  const tx = db.transaction([loja, 'pendentes'], 'readwrite')
  const fila = tx.objectStore('pendentes')
  for (const p of await fila.index('loja').getAll(loja)) {
    const c = mapa.get(p.id)
    if (c && canonico(await tx.objectStore(loja).get(p.id)) === canonico(c)) void fila.delete(p.chave)
  }
  await tx.done
}

export async function contarPendentes(lojas: readonly Loja[]): Promise<number> {
  const db = await abrir()
  const n = await Promise.all(lojas.map((l) => db.countFromIndex('pendentes', 'loja', l)))
  return n.reduce((a, b) => a + b, 0)
}

export async function gravarFoto(f: Foto): Promise<void> {
  const tx = (await abrir()).transaction('fotos', 'readwrite', { durability: 'strict' })
  void tx.store.put(f)
  await tx.done
}

export async function lerFoto(id: string): Promise<Foto | undefined> {
  return (await abrir()).get('fotos', id)
}

export async function todasAsFotos(): Promise<Foto[]> {
  return (await abrir()).getAll('fotos')
}

export async function idsDasFotos(): Promise<string[]> {
  return (await abrir()).getAllKeys('fotos')
}

export async function fotosPorEnviar(): Promise<Foto[]> {
  return (await abrir()).getAllFromIndex('fotos', 'enviada', 0)
}

export async function contarFotosPorEnviar(): Promise<number> {
  return (await abrir()).countFromIndex('fotos', 'enviada', 0)
}

/** Se a foto foi trocada durante o envio, ela já não existe aqui e continua assim. */
export async function marcarEnviada(id: string): Promise<void> {
  const tx = (await abrir()).transaction('fotos', 'readwrite')
  const f = await tx.store.get(id)
  if (f) void tx.store.put({ ...f, enviada: 1 })
  await tx.done
}

export async function apagarFotoLocal(id: string): Promise<void> {
  await (await abrir()).delete('fotos', id)
}

export async function lerMeta<T>(chave: string): Promise<T | undefined> {
  return (await (await abrir()).get('meta', chave)) as T | undefined
}

export async function gravarMeta(chave: string, valor: unknown): Promise<void> {
  await (await abrir()).put('meta', valor, chave)
}

export async function apagarMeta(chave: string): Promise<void> {
  await (await abrir()).delete('meta', chave)
}
