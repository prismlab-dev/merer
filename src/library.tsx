import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { BookOpen, Plus, Star } from 'lucide-react'
import {
  type Book, type Hit, type Measure, type Shelf, type Tome,
  estimate, finishedIn, moveShelf, newBook, percent, progressText, fetchChapters, searchBooks, setMeasure, tomeStats, withTomes,
} from './books'
import { bibleBook } from './bible'
import { TomeEditor, TomeGrid, TomesHead } from './tomes'
import { diffDays, fmtDay, parseISO, today, uid } from './lib'
import type { Action, State } from './store'
import { Dialog, Field, Icon, PALETTE, Segmented, btnGhost, btnPrimary, colorFor, inputCls, tint } from './ui'
import { DateField, NumberField, Select, Slider } from './controls'
import { Sortable, useRow } from './sortable'
import { Header } from './views'

const MEASURES: { value: Measure; label: string }[] = [
  { value: 'pages', label: 'Páginas' }, { value: 'chapters', label: 'Capítulos' }, { value: 'volumes', label: 'Tomos' }, { value: 'percent', label: '%' },
]
const SHELVES: { value: Shelf; label: string }[] = [
  { value: 'want', label: 'Quero ler' }, { value: 'reading', label: 'Lendo' }, { value: 'done', label: 'Lido' }, { value: 'dropped', label: 'Abandonado' },
]
const DEFAULT_GOAL = 12

/** Real cover when we have one; otherwise a flat tinted cover in the app's own type. */
function Cover({ book, className = 'w-full', small }: { book: Pick<Book, 'title' | 'author' | 'cover'>; className?: string; small?: boolean }) {
  const [broken, setBroken] = useState<string | null>(null)
  const color = colorFor(book.title)
  return (
    <span aria-hidden className={`relative block aspect-[2/3] shrink-0 overflow-hidden rounded-lg bg-raised ring-1 ring-white/[0.08] ${className}`}>
      {book.cover && broken !== book.cover
        ? <img src={book.cover} alt="" draggable={false} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(book.cover)} className="size-full object-cover" />
        : <span className="flex size-full flex-col justify-between p-2 text-left" style={{ background: tint(color, 24) }}>
            <span className="h-[3px] w-5 rounded-full" style={{ background: color }} />
            {!small && <span className="line-clamp-4 text-[12px] leading-tight font-semibold break-words">{book.title}</span>}
            {!small && <span className="truncate text-[10px] text-white/50">{book.author}</span>}
          </span>}
    </span>
  )
}

const Head = ({ title, count, action }: { title: string; count?: number; action?: ReactNode }) => (
  <header className="mb-3 flex items-center gap-2 border-b border-white/[0.08] pb-2">
    <h2 className="text-[13px] font-semibold">{title}</h2>
    <span className="flex-1 text-xs text-white/65 tabular-nums">{count}</span>{action}
  </header>
)
const Bar = ({ value, color }: { value: number; color: string }) => (
  <span className="block h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
    <span className="block h-full origin-left rounded-full transition-transform duration-500" style={{ background: color, transform: `scaleX(${Math.min(1, value)})` }} />
  </span>
)
const Stars = ({ n, size = 'size-3', onPick }: { n: number; size?: string; onPick?: (n: number) => void }) => (
  <span className="flex gap-0.5" role={onPick ? 'group' : 'img'} aria-label={n ? `Nota ${n} de 5` : 'Sem nota'}>
    {[1, 2, 3, 4, 5].map(i => {
      const star = <Star className={`${size} ${i <= n ? 'fill-saffron text-saffron' : 'text-ink-4'}`} strokeWidth={1.5} aria-hidden />
      return onPick
        ? <button key={i} type="button" aria-label={`Dar nota ${i}`} aria-pressed={i === n} onClick={() => onPick(i === n ? 0 : i)} className="press rounded-md p-0.5">{star}</button>
        : <span key={i}>{star}</span>
    })}
  </span>
)

const month = (day: string) => parseISO(day).toLocaleString('pt-BR', { month: 'short' }).replace('.', '')
const ago = (day: string) => {
  const n = diffDays(day, today())
  return n <= 0 ? 'hoje' : n === 1 ? 'ontem' : n < 14 ? `há ${n} dias` : n < 60 ? `há ${Math.floor(n / 7)} semanas` : `em ${fmtDay(day)}`
}

export function LibraryView({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const books = state.books ?? []
  const goal = state.bookGoal ?? DEFAULT_GOAL
  const year = today().slice(0, 4)
  const [openId, setOpenId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [undo, setUndo] = useState<Book | null>(null)
  const [allNotes, setAllNotes] = useState(false)
  const [editGoal, setEditGoal] = useState(false)

  const on = (shelf: Shelf) => books.filter(b => b.shelf === shelf)
  const reading = on('reading'), want = on('want'), dropped = on('dropped')
  const thisYear = finishedIn(books, year)
  const readList = finishedIn(books, '') // every year, newest first
  const notes = books.flatMap(b => b.notes.map(n => ({ ...n, book: b }))).reverse()
  const open = books.find(b => b.id === openId)

  const save = (book: Book) => {
    const before = books.find(b => b.id === book.id)
    if (before && before.shelf !== 'done' && book.shelf === 'done') { setUndo(before); setOpenId(null) }
    dispatch({ type: 'saveBook', book })
  }
  useEffect(() => {
    if (!undo) return
    const id = setTimeout(() => setUndo(null), 8000)
    return () => clearTimeout(id)
  }, [undo])

  const addBtn = (
    <button type="button" className={`${btnPrimary} press max-sm:px-2.5`} onClick={() => setAdding(true)} aria-label="Adicionar livro">
      <Plus className="size-4" aria-hidden /><span className="max-sm:hidden">Adicionar livro</span>
    </button>
  )
  const coverCell = (b: Book, extra?: ReactNode) => (
    <button type="button" onClick={() => setOpenId(b.id)} aria-label={`${b.title}, ${b.author}`} title={b.title} className="press block w-full rounded-lg text-left">
      <Cover book={b} />{extra}
    </button>
  )
  const grid = 'grid grid-cols-4 gap-x-3 gap-y-4 sm:grid-cols-8'

  return (
    <>
      <Header title="Biblioteca" sub={books.length ? `${reading.length} lendo · ${want.length} na fila · ${thisYear.length} lido${thisYear.length === 1 ? '' : 's'} em ${year}` : 'Os livros que você quer ler, está lendo e já leu.'}>
        {books.length ? addBtn : null}
      </Header>

      {!books.length ? (
        <div className="mx-auto mt-12 flex max-w-sm flex-col items-center text-center">
          <span className="grid size-14 place-items-center rounded-2xl" style={{ background: tint(PALETTE.iris, 14), color: PALETTE.iris }}><BookOpen className="size-6" strokeWidth={1.75} aria-hidden /></span>
          <h2 className="mt-4 text-[15px] font-semibold">Nenhum livro por aqui</h2>
          <p className="mt-1 text-sm text-ink-2">Adicione o que está lendo agora, ou um que quer ler. Digite o título e a capa vem junto.</p>
          <button type="button" className={`${btnPrimary} press mt-5`} onClick={() => setAdding(true)}><Plus className="size-4" aria-hidden />Adicionar livro</button>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-10 px-1 pt-3 xl:grid-cols-[minmax(0,760px)_300px] xl:justify-between">
          <div className="min-w-0 space-y-9">
            <section>
              <Head title="Lendo agora" count={reading.length} />
              {reading.length ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {reading.map(b => (
                    <button key={b.id} type="button" onClick={() => setOpenId(b.id)} className="press flex min-w-0 gap-4 rounded-2xl bg-white/[0.035] p-3.5 backdrop-blur-xl text-left transition-colors hover:bg-white/[0.06]">
                      <Cover book={b} className="w-[88px] self-start" />
                      <span className="flex min-w-0 flex-1 flex-col self-stretch">
                        <span className="truncate text-[15px] font-semibold">{b.title}</span>
                        <span className="truncate text-[13px] text-white/75">{b.author}</span>
                        <span className="mt-auto flex items-baseline gap-2 tabular-nums"><b className="text-2xl font-semibold">{percent(b)}%</b><span className="truncate text-xs text-white/85">{progressText(b)}</span></span>
                        <span className="mt-1.5 block"><Bar value={percent(b) / 100} color={PALETTE.iris} /></span>
                        <span className="mt-2 flex items-center justify-between text-xs text-white/75">Lido {ago(b.updatedAt)}<span className="font-medium text-white">Atualizar</span></span>
                      </span>
                    </button>
                  ))}
                </div>
              ) : <p className="text-sm text-white/65">Nada em leitura. Abra um livro da fila e mude a estante para “Lendo”.</p>}
            </section>

            <section>
              <Head title="Quero ler" count={want.length} action={want.length > 1 ? <span className="text-xs text-white/75 max-sm:hidden">Arraste para mudar a ordem</span> : null} />
              {want.length ? (
                <Sortable grid ids={want.map(b => b.id)} onMove={(from, to) => dispatch({ type: 'reorder', list: 'books', from, to })}>
                  <ul className={grid}>{want.map(b => <QueueItem key={b.id} book={b} onOpen={() => setOpenId(b.id)} />)}</ul>
                </Sortable>
              ) : <p className="text-sm text-white/65">Sua fila está vazia.</p>}
            </section>

            <section>
              <Head title="Lidos" count={readList.length} />
              {readList.length ? (
                <ul className={grid}>
                  {readList.map(({ book, date }) => (
                    <li key={book.id + date} className="min-w-0">
                      {coverCell(book, <>
                        <span className="mt-1.5 block"><Stars n={book.rating} size="size-2.5" /></span>
                        <span className="mt-1 block text-[11px] text-white/75">{month(date)}{!date.startsWith(year) && ` ${date.slice(0, 4)}`}</span>
                      </>)}
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-white/65">Os livros que você concluir aparecem aqui.</p>}
            </section>

            {dropped.length > 0 && (
              <section>
                <Head title="Abandonados" count={dropped.length} />
                <ul className={grid}>{dropped.map(b => <li key={b.id} className="min-w-0 opacity-60">{coverCell(b)}</li>)}</ul>
              </section>
            )}
          </div>

          <aside className="space-y-8">
            <Goal done={thisYear.map(x => x.date)} goal={goal} year={year} editing={editGoal} onEdit={() => setEditGoal(v => !v)} onChange={n => dispatch({ type: 'setBookGoal', goal: n })} />
            {notes.length > 0 && (
              <section>
                <Head title="Trechos e anotações" action={notes.length > 3 ? <button type="button" onClick={() => setAllNotes(v => !v)} className="text-xs text-white/75 hover:text-white">{allNotes ? 'Ver menos' : 'Ver todos'}</button> : null} />
                <div className="space-y-3">
                  {(allNotes ? notes : notes.slice(0, 3)).map(n => (
                    <button key={n.id} type="button" onClick={() => setOpenId(n.book.id)} className="press block w-full rounded-2xl bg-white/[0.035] p-4 text-left transition-colors hover:bg-white/[0.06]">
                      <span className="line-clamp-4 text-sm leading-snug font-medium whitespace-pre-line">{n.text}</span>
                      <span className="mt-3 flex items-center gap-2 text-xs text-white/75"><span className="size-2 shrink-0 rounded-[2px]" style={{ background: colorFor(n.book.title) }} /><span className="truncate">{n.book.title}{n.where && `, ${n.where}`}</span></span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </aside>
        </div>
      )}

      {open && <BookPanel key={open.id} book={open} onChange={save} onClose={() => setOpenId(null)}
        onRemove={() => { dispatch({ type: 'removeBook', id: open.id }); setOpenId(null) }} />}
      {adding && <AddBook owned={books.find(b => b.preset === 'bible')} onClose={() => setAdding(false)}
        onOpen={id => { setAdding(false); setOpenId(id) }} onAdd={b => { dispatch({ type: 'saveBook', book: b }); setAdding(false) }} />}
      {undo && createPortal(
        <div role="status" className="rise fixed bottom-24 left-1/2 z-[60] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-full border border-white/[0.1] bg-raised py-2 pr-2 pl-4 text-sm whitespace-nowrap shadow-[0_20px_45px_-20px_rgba(0,0,0,0.85)] lg:bottom-5">
          <Icon name="done" className="size-4 shrink-0 text-lagoon" />
          <span className="truncate">{undo.title} concluído: {thisYear.length} de {goal} na meta</span>
          <button type="button" onClick={() => { dispatch({ type: 'saveBook', book: undo }); setUndo(null) }} className="rounded-full px-3 py-1 font-medium text-iris hover:bg-white/[0.06]">Desfazer</button>
        </div>, document.body)}
    </>
  )
}

function QueueItem({ book, onOpen }: { book: Book; onOpen: () => void }) {
  const { ref, style, handle, dragging } = useRow(book.id, true)
  return (
    <li ref={ref} style={style} className={`min-w-0 select-none [-webkit-touch-callout:none] ${dragging ? 'relative z-10' : ''}`}>
      <button type="button" {...handle} onClick={onOpen} title={book.title} className={`block w-full rounded-lg text-left transition-transform duration-150 ${dragging ? 'scale-105 cursor-grabbing drop-shadow-2xl' : 'cursor-grab'}`}>
        <Cover book={book} />
        <span className="mt-1.5 line-clamp-2 text-xs leading-snug text-white/70">{book.title}</span>
      </button>
    </li>
  )
}

function Goal({ done, goal, year, editing, onEdit, onChange }: { done: string[]; goal: number; year: string; editing: boolean; onEdit: () => void; onChange: (n: number) => void }) {
  const months = Array.from({ length: 12 }, (_, i) => done.filter(d => Number(d.slice(5, 7)) === i + 1).length)
  const max = Math.max(2, ...months)
  const now = Number(today().slice(5, 7)) - 1
  const left = goal - done.length
  const daysLeft = diffDays(today(), `${year}-12-31`)
  return (
    <section>
      <Head title={`Meta de ${year}`} action={<button type="button" onClick={onEdit} aria-expanded={editing} className="text-xs text-white/75 hover:text-white">{editing ? 'Pronto' : 'Editar'}</button>} />
      {editing && <div className="mb-3 flex items-center gap-2 text-sm text-ink-2"><NumberField value={goal} onChange={n => n && onChange(n)} min={1} max={999} ariaLabel="Livros por ano" />livros no ano</div>}
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-2xl font-semibold tabular-nums">{done.length}<span className="text-base text-white/65">/{goal}</span></span>
        <span className="text-white/65 tabular-nums">{Math.round((done.length / goal) * 100)}%</span>
      </div>
      <div className="mt-3"><Bar value={done.length / goal} color={PALETTE.lagoon} /></div>
      <div className="mt-4 grid grid-cols-12 gap-1" role="img" aria-label={`Livros concluídos por mês em ${year}: ${months.join(', ')}`}>
        {months.map((n, i) => (
          <div key={i} className="flex flex-col items-center gap-1">
            <div className="flex h-12 w-full items-end overflow-hidden rounded-md bg-white/[0.03]">
              <div className="w-full rounded-md" style={{ height: `${(n / max) * 100}%`, background: i === now ? PALETTE.lagoon : tint(PALETTE.lagoon, 40) }} />
            </div>
            <span className={`text-[10px] ${i === now ? 'text-white' : 'text-white/65'}`}>{'JFMAMJJASOND'[i]}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-white/65">{left > 0 ? `${left === 1 ? 'Falta 1 livro' : `Faltam ${left} livros`} e ${daysLeft === 1 ? 'resta 1 dia' : `restam ${daysLeft} dias`}.` : 'Meta batida.'}</p>
    </section>
  )
}

function BookPanel({ book, onChange, onRemove, onClose }: { book: Book; onChange: (b: Book) => void; onRemove: () => void; onClose: () => void }) {
  const [removing, setRemoving] = useState(false)
  const [note, setNote] = useState('')
  const [where, setWhere] = useState('')
  const [editing, setEditing] = useState(false)
  const [noting, setNoting] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  // Focus the panel itself, so opening it does not draw a ring around the close button.
  useEffect(() => panel.current?.focus(), [])
  useEffect(() => {
    // Escape belongs to the dialog on top (remove book, delete tome) before it belongs to the panel.
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && document.querySelectorAll('[role=dialog]').length < 2 && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const set = (patch: Partial<Book>) => onChange({ ...book, ...patch })
  const move = (current: number) => set({ current, updatedAt: today() })
  const pace = estimate(book)
  const percentMode = book.measure === 'percent'
  const unit = book.measure === 'chapters' ? 'capítulos' : book.measure === 'volumes' ? 'tomos' : 'páginas'
  const max = percentMode ? 100 : book.total ?? 99999
  const volumes = book.measure === 'volumes'
  const tomes = volumes ? book.tomes ?? [] : []
  const stats = tomeStats(tomes)
  // The first mark on a queued book means it is being read.
  const setTomes = (next: Tome[]) => onChange(withTomes(book.shelf === 'want' && tomeStats(next).read ? moveShelf(book, 'reading') : book, next))
  // A list that was just emptied, or never written, is edited in place.
  const listing = editing || !tomes.length
  const editBtn = <button type="button" onClick={() => setEditing(v => !v)} className="rounded-full px-2 py-1 text-xs text-ink-2 hover:bg-white/[0.07]">{listing ? 'Pronto' : 'Editar lista'}</button>
  const addNote = () => {
    if (!note.trim()) return
    set({ notes: [...book.notes, { id: uid(), text: note.trim(), where: where.trim() }] })
    setNote(''); setWhere(''); setNoting(false)
  }
  const bare = 'w-full min-w-0 rounded-md bg-transparent outline-none focus:bg-white/[0.05]'

  return createPortal(
    <div className="fade fixed inset-0 z-50 flex justify-end bg-black/60" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={book.title} className="slide outline-none h-full w-full max-w-[760px] overflow-y-auto overscroll-contain border-l border-white/[0.08] bg-surface text-white shadow-[-24px_0_50px_-24px_rgba(0,0,0,0.9)]">
        <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-white/[0.06] bg-surface px-5 py-3 text-[13px] text-ink-2">
          <BookOpen className="size-4 text-iris" strokeWidth={1.75} aria-hidden /><span className="flex-1">Livro</span>
          <button type="button" aria-label="Fechar" onClick={onClose} className="grid size-8 place-items-center rounded-full hover:bg-white/[0.06] hover:text-white"><Icon name="x" /></button>
        </header>
        <div className="grid md:grid-cols-[1fr_280px]">
          <section className="min-w-0 space-y-5 p-5">
            <div className="flex gap-4">
              <Cover book={book} className="w-[104px]" />
              <div className="min-w-0 flex-1 self-end">
                {/* An emptied title falls back to the old one on blur. */}
                <input key={book.title} defaultValue={book.title} aria-label="Título" onBlur={e => { const t = e.target.value.trim(); if (t && t !== book.title) set({ title: t }); else e.target.value = book.title }}
                  onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} className={`${bare} text-xl font-semibold tracking-[-0.01em]`} />
                <input value={book.author} aria-label="Autor" placeholder="Autor" onChange={e => set({ author: e.target.value })} className={`${bare} text-sm text-white/75 placeholder:text-white/30`} />
              </div>
            </div>

            <Field label="Progresso medido em"><Segmented value={book.measure} onChange={m => onChange(setMeasure(book, m))} options={MEASURES} /></Field>
            {tomes.length > 0 && (
              <>
                <div>
                  <p className="mb-2 flex flex-wrap items-baseline gap-2 tabular-nums">
                    <b className="text-2xl font-semibold">{percent(book)}%</b>
                    <span className="text-xs text-ink-2">{stats.full} de {tomes.length} {tomes.length === 1 ? 'tomo' : 'tomos'}, {stats.read.toLocaleString('pt-BR')} de {stats.chapters.toLocaleString('pt-BR')} capítulos</span>
                  </p>
                  <Bar value={percent(book) / 100} color={PALETTE.iris} />
                </div>
                {stats.full === tomes.length && book.shelf !== 'done' && (
                  <div className="flex flex-wrap items-center gap-3 rounded-xl bg-lagoon/10 px-3.5 py-3 text-sm">
                    <Icon name="done" className="size-4 shrink-0 text-lagoon" /><span className="min-w-0 flex-1">Você leu os {tomes.length} {book.preset === 'bible' ? 'livros' : 'tomos'}.</span>
                    <button type="button" onClick={() => onChange(moveShelf(book, 'done'))} className={btnPrimary}>Concluir livro</button>
                  </div>
                )}
              </>
            )}
            {volumes && (
              <div>
                {listing ? <>
                  <TomesHead>{tomes.length ? editBtn : null}</TomesHead>
                  <TomeEditor tomes={tomes} onChange={next => { setEditing(true); setTomes(next) }} />
                </> : <TomeGrid tomes={tomes} action={editBtn} onChange={setTomes} />}
              </div>
            )}
            {!tomes.length && (!volumes || !!book.total || !!book.current) && (
              <Field label="Onde você está" hint={!percentMode && book.total ? `faltam ${Math.max(0, book.total - book.current)} ${unit}` : undefined}>
                {(percentMode || !!book.total) && (
                  <div className="mb-3 flex items-center gap-3">
                    <Slider value={Math.min(book.current, max)} onChange={move} max={max} ariaLabel="Progresso" />
                    <span className="w-10 text-right text-sm font-medium tabular-nums">{percent(book)}%</span>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-3 text-sm text-white/75">
                  <NumberField value={book.current} onChange={n => move(n ?? 0)} max={max} ariaLabel="Posição atual" />
                  {percentMode ? <span>%</span> : <>
                    <span>de</span>
                    {/* Reads as text, still editable. */}
                  <input value={book.total ?? ''} inputMode="numeric" placeholder="total" aria-label="Total" onChange={e => set({ total: Number(e.target.value.replace(/\D/g, '').slice(0, 5)) || null })}
                    className="w-16 rounded-md bg-transparent px-1 text-sm text-white/75 tabular-nums outline-none hover:bg-white/[0.05] focus:bg-white/[0.05] focus:text-white" />
                  </>}
                </div>
              </Field>
            )}

            <Field label="Trechos e anotações">
              <div className="space-y-2">
                {book.notes.map(n => (
                  <div key={n.id} className="group flex items-start gap-2 rounded-xl bg-white/[0.035] px-3.5 py-3">
                    <div className="min-w-0 flex-1"><p className="text-sm break-words whitespace-pre-line">{n.text}</p>{n.where && <p className="mt-1 text-xs text-white/75">{n.where}</p>}</div>
                    <button type="button" aria-label="Apagar anotação" onClick={() => set({ notes: book.notes.filter(x => x.id !== n.id) })} className="grid size-7 shrink-0 place-items-center rounded-full text-white/75 hover:bg-white/[0.06] hover:text-coral"><Icon name="trash" className="size-3.5" /></button>
                  </div>
                ))}
                {!noting ? (
                  <button type="button" onClick={() => setNoting(true)} className="flex w-full items-center gap-2 rounded-xl border border-white/[0.08] px-3.5 py-2.5 text-sm text-ink-2 hover:bg-white/[0.04]"><Plus className="size-4 text-iris" aria-hidden />Adicionar trecho ou anotação</button>
                ) : <>
                <textarea autoFocus rows={2} value={note} onChange={e => setNote(e.target.value)} onKeyDown={e => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && addNote()} placeholder="Um trecho que marcou, ou uma anotação sua" aria-label="Nova anotação" className={`${inputCls} resize-none`} />
                <div className="flex gap-2">
                  <input value={where} onChange={e => setWhere(e.target.value)} onKeyDown={e => e.key === 'Enter' && addNote()} placeholder="Onde? página 14" aria-label="Onde está no livro" className={inputCls} />
                  <button type="button" onClick={addNote} disabled={!note.trim()} className={`${btnPrimary} shrink-0`}>Anotar</button>
                </div>
                </>}
              </div>
            </Field>
          </section>

          <aside className="space-y-5 border-t border-white/[0.06] p-5 md:border-t-0 md:border-l">
            <Field label="Estante"><Select value={book.shelf} onChange={s => onChange(moveShelf(book, s))} options={SHELVES} ariaLabel="Estante" /></Field>
            {book.startedAt && <Field label="Começou em"><p className="text-sm">{fmtDay(book.startedAt)}</p></Field>}
            {pace && <Field label="Ritmo" hint={`${pace.perDay} ${pace.unit} por dia`}><p className="text-sm">Termina em {fmtDay(pace.end)}</p></Field>}
            {book.finished.length > 0 && (
              <Field label={book.finished.length > 1 ? `Lido ${book.finished.length} vezes` : 'Concluído em'}>
                <div className="space-y-2">
                  {book.finished.map((d, i) => (
                    <DateField key={d} value={d} ariaLabel="Data de conclusão" onChange={v => v && set({ finished: book.finished.map((x, j) => (j === i ? v : x)).sort() })} />
                  ))}
                </div>
              </Field>
            )}
            <Field label="Nota"><Stars n={book.rating} size="size-5" onPick={rating => set({ rating })} /></Field>
            {book.shelf === 'done'
              ? <button type="button" onClick={() => onChange(moveShelf(book, 'reading'))} className={`${btnPrimary} press w-full justify-center`}><Icon name="reset" />Ler de novo</button>
              : <button type="button" onClick={() => onChange(moveShelf(book, 'done'))} className={`${btnPrimary} press w-full justify-center`}><Icon name="done" />Concluir livro</button>}
            <button type="button" onClick={() => setRemoving(true)} className={`${btnGhost} w-full justify-center`}><Icon name="trash" />Remover da biblioteca</button>
          </aside>
        </div>
      </div>
      {removing && (
        <Dialog title="Remover livro" onClose={() => setRemoving(false)} footer={<>
          <button type="button" className={btnGhost} onClick={() => setRemoving(false)}>Cancelar</button>
          <button type="button" className={`${btnPrimary} !bg-coral`} onClick={onRemove}>Remover</button>
        </>}>
          <p className="text-sm text-ink-2">Remover “{book.title}” apaga o progresso, as anotações e o histórico de leitura. Não dá para desfazer.</p>
        </Dialog>
      )}
    </div>, document.body)
}

function AddBook({ owned, onAdd, onOpen, onClose }: { owned?: Book; onAdd: (b: Book) => void; onOpen: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [found, setFound] = useState<{ q: string; hits: Hit[]; failed?: boolean }>({ q: '', hits: [] })
  const [pick, setPick] = useState<Hit | null>(null)
  const [byHand, setByHand] = useState(false)
  const [author, setAuthor] = useState('')
  const [measure, setMeasureValue] = useState<Measure>('pages')
  const [total, setTotal] = useState<number | null>(null)
  const [shelf, setShelf] = useState<Shelf>('want')
  const [date, setDate] = useState(today())
  const [tomes, setTomes] = useState<Tome[]>([])
  const [toc, setToc] = useState<{ key: string; n: number | null } | null>(null)
  const needle = q.trim()
  const tocKey = measure === 'chapters' ? pick?.key : undefined

  // Fills an empty total only; what was typed stays.
  useEffect(() => {
    if (!tocKey) return
    const ctrl = new AbortController()
    fetchChapters(tocKey, ctrl.signal)
      .then(n => { setToc({ key: tocKey, n }); setTotal(t => t ?? n) })
      .catch(() => { if (!ctrl.signal.aborted) setToc({ key: tocKey, n: null }) })
    return () => ctrl.abort()
  }, [tocKey])

  useEffect(() => {
    if (needle.length < 3) return
    const ctrl = new AbortController()
    const id = setTimeout(() => {
      searchBooks(needle, ctrl.signal)
        .then(hits => setFound({ q: needle, hits }))
        .catch(() => { if (!ctrl.signal.aborted) setFound({ q: needle, hits: [], failed: true }) })
    }, 400)
    return () => { clearTimeout(id); ctrl.abort() }
  }, [needle])

  const searching = needle.length >= 3 && found.q !== needle
  const hits = needle.length >= 3 ? found.hits : []
  const choose = (h: Hit | null) => { setPick(h); setTotal(measure === 'pages' ? h?.pages ?? null : null) }
  const title = pick?.title ?? needle
  const submit = () => {
    if (!title) return
    const book = newBook({ title, author: pick?.author ?? author.trim(), cover: pick?.cover ?? null, measure, total: measure === 'percent' ? null : total })
    onAdd(moveShelf(measure === 'volumes' && tomes.length ? withTomes(book, tomes) : book, shelf, shelf === 'done' ? date : today()))
  }
  // The ready-made Bible is added once; picking it again opens the copy you have.
  const addBible = () => (owned ? onOpen(owned.id) : onAdd(moveShelf(bibleBook(), shelf, shelf === 'done' ? date : today())))

  return (
    <Dialog title="Adicionar livro" onClose={onClose} footer={<>
      <button type="button" className={btnGhost} onClick={onClose}>Cancelar</button>
      <button type="button" className={btnPrimary} disabled={!title} onClick={submit}>Adicionar livro</button>
    </>}>
      {/* The form scrolls on short screens so the footer stays reachable. */}
      <div className="-mx-1 max-h-[52vh] space-y-4 overflow-y-auto px-1">
        <input autoFocus value={q} onChange={e => { setQ(e.target.value); if (pick) choose(null) }} onKeyDown={e => e.key === 'Enter' && submit()} placeholder="Título ou autor" aria-label="Título ou autor" className={inputCls} />
        {!needle && (
          <Field label="Modelos prontos">
            <button type="button" onClick={addBible} className="flex w-full items-center gap-3 rounded-xl bg-white/[0.035] p-2.5 text-left hover:bg-white/[0.07]">
              <Cover book={{ title: 'Bíblia Sagrada', author: '', cover: '/covers/biblia.svg' }} small className="w-11" />
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Bíblia Sagrada</span><span className="block text-xs text-white/75">{owned ? 'Já está na sua biblioteca. Abrir' : '66 livros e 1.189 capítulos, protestante'}</span></span>
              <Icon name={owned ? 'chevron' : 'plus'} className="size-4 shrink-0 text-iris" />
            </button>
          </Field>
        )}
        {needle.length >= 3 && (
          <div aria-live="polite">
            {searching && <p className="px-2 text-xs text-white/75">Buscando…</p>}
            {!searching && found.failed && <p className="px-2 text-xs text-coral">Não deu para buscar agora. Dá para adicionar à mão.</p>}
            {!searching && !found.failed && !hits.length && <p className="px-2 text-xs text-white/75">Nenhum livro com esse nome. Adicione à mão: o título é o que você digitou.</p>}
            <ul className="space-y-1">
              {(pick ? [pick] : hits).map(h => (
                <li key={h.key}>
                  <button type="button" aria-pressed={pick?.key === h.key} onClick={() => choose(pick?.key === h.key ? null : h)} className={`flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-white/[0.05] ${pick?.key === h.key ? 'bg-white/[0.07]' : ''}`}>
                    <Cover book={h} small className="w-9" />
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{h.title}</span><span className="block truncate text-xs text-white/75">{[h.author, h.pages && `${h.pages} páginas`].filter(Boolean).join(' · ')}</span></span>
                    {pick?.key === h.key && <Icon name="done" className="size-4 shrink-0 text-iris" />}
                  </button>
                </li>
              ))}
            </ul>
            {!pick && !byHand && hits.length > 0 && <p className="px-2 pt-1 text-xs text-white/75">Não achou? <button type="button" onClick={() => setByHand(true)} className="text-iris">Cadastrar “{needle}” à mão</button></p>}
          </div>
        )}
        {!pick && needle && (byHand || (!searching && !hits.length)) && <Field label="Autor"><input value={author} onChange={e => setAuthor(e.target.value)} onKeyDown={e => e.key === 'Enter' && submit()} aria-label="Autor" placeholder="Opcional" className={inputCls} /></Field>}
        <Field label="Progresso medido em"><Segmented value={measure} onChange={m => { setMeasureValue(m); setTotal(m === 'pages' ? pick?.pages ?? null : null) }} options={MEASURES} /></Field>
        {measure === 'volumes' ? <Field label="Tomos"><TomeEditor tomes={tomes} onChange={setTomes} /></Field>
          : measure !== 'percent' && !(measure === 'pages' && pick?.pages) && <Field label="Total"><NumberField value={total} onChange={setTotal} max={99999} placeholder="total" ariaLabel="Total" />
            {tocKey && <p aria-live="polite" className="mt-1 text-xs text-white/75">{toc?.key !== tocKey ? 'Procurando no sumário…' : !toc.n ? 'Sem sumário no Open Library. Preencha à mão.' : total === toc.n ? 'Tirado do sumário, confira.' : `O sumário indica ${toc.n}.`}</p>}
          </Field>}
        <Field label="Estante"><Select value={shelf} onChange={setShelf} options={SHELVES} ariaLabel="Estante" /></Field>
        {shelf === 'done' && <Field label="Terminou em"><DateField value={date} onChange={d => d && setDate(d)} ariaLabel="Terminou em" /></Field>}
      </div>
    </Dialog>
  )
}
