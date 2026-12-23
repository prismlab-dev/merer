import { useState, type CSSProperties } from 'react'
import { type Note, uid } from './lib'
import type { Ctx } from './tasks'
import { Icon, PROJECT_COLORS } from './ui'
import { Header } from './views'

const blank = (color: string): Note => ({ id: uid(), text: '', color, pinned: false, updatedAt: new Date().toISOString() })
const ago = (iso: string) => {
  const m = Math.round((Date.now() - +new Date(iso)) / 60000)
  return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : new Date(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })
}

/** A note card; its colour is the dot in the footer and the pin. */
function Slip({ note, ctx, compact, autoFocus, onOpen }: { note: Note; ctx: Ctx; compact?: boolean; autoFocus?: boolean; onOpen?: () => void }) {
  const save = (patch: Partial<Note>) => ctx.dispatch({ type: 'saveNote', note: { ...note, ...patch, updatedAt: new Date().toISOString() } })
  const [title, ...rest] = note.text.split('\n')
  return (
    <article style={{ '--c': note.color } as CSSProperties} className={`group flex flex-col rounded-[14px] bg-raised px-4 pt-4 pb-3 ${compact ? '' : 'min-h-[170px]'}`}>
      {compact ? (
        <button type="button" onClick={onOpen} className="block w-full text-left text-sm leading-snug">
          <p className="font-medium text-white">{title || 'Sem título'}</p>
          {rest.join(' ').trim() && <p className="mt-1 line-clamp-3 text-white/65">{rest.join(' ')}</p>}
        </button>
      ) : (
        <textarea autoFocus={autoFocus} value={note.text} aria-label="Texto da anotação" placeholder="Escreva algo…" rows={Math.max(3, note.text.split('\n').length + 1)}
          onChange={e => save({ text: e.target.value })} onBlur={() => !note.text.trim() && ctx.dispatch({ type: 'removeNote', id: note.id })}
          className="block w-full flex-1 resize-none bg-transparent text-sm leading-relaxed text-white/85 outline-none placeholder:text-white/35 first-line:font-medium first-line:text-white" />
      )}
      <footer className="mt-auto flex items-center gap-1 pt-2 text-[11px] text-white/40">
        <span aria-hidden className="mr-1 size-2 shrink-0 rounded-[2px] bg-(--c)" />
        <span className="flex-1 tabular-nums">{ago(note.updatedAt)}</span>
        {!compact && PROJECT_COLORS.map(c => (
          <button key={c} type="button" aria-label="Mudar cor" aria-pressed={c === note.color} onClick={() => save({ color: c })}
            className="size-3.5 rounded-full opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 aria-pressed:ring-2 aria-pressed:ring-white/60" style={{ background: c }} />
        ))}
        <button type="button" aria-label={note.pinned ? 'Tirar do Início' : 'Fixar no Início'} title={note.pinned ? 'Tirar do Início' : 'Fixar no Início'} onClick={() => save({ pinned: !note.pinned })}
          className={`ml-1 grid size-6 place-items-center rounded-md hover:bg-white/[0.08] hover:text-white ${note.pinned ? 'text-(--c)' : ''}`}><Icon name={note.pinned ? 'pin' : 'unpin'} className="size-3.5" /></button>
        {!compact && <button type="button" aria-label="Apagar anotação" onClick={() => ctx.dispatch({ type: 'removeNote', id: note.id })}
          className="grid size-6 place-items-center rounded-md hover:bg-white/[0.08] hover:text-coral"><Icon name="trash" className="size-3.5" /></button>}
      </footer>
    </article>
  )
}

export function NotesView({ ctx, focus }: { ctx: Ctx; focus?: string }) {
  const [fresh, setFresh] = useState<string | null>(focus ?? null)
  const notes = [...ctx.state.notes].sort((a, b) => Number(b.pinned) - Number(a.pinned))
  const add = () => {
    const n = blank(PROJECT_COLORS[ctx.state.notes.length % PROJECT_COLORS.length])
    ctx.dispatch({ type: 'saveNote', note: n }); setFresh(n.id)
  }
  return (
    <>
      <Header title="Anotações" sub={`${notes.length} anotaç${notes.length === 1 ? 'ão' : 'ões'}`}>
        <button type="button" onClick={add} className="press inline-flex items-center gap-1.5 rounded-full bg-iris px-3.5 py-1.5 text-sm font-medium text-on hover:brightness-110">
          <Icon name="plus" className="size-3.5" />Nova anotação
        </button>
      </Header>
      {notes.length ? (
        <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {notes.map(n => <Slip key={n.id} note={n} ctx={ctx} autoFocus={n.id === fresh} />)}
        </div>
      ) : (
        <button type="button" onClick={add} className="w-full rounded-2xl border border-dashed border-white/15 py-14 text-sm text-white/50 hover:border-white/30 hover:text-white">
          Nenhuma anotação ainda. Clique para escrever a primeira.
        </button>
      )}
    </>
  )
}
