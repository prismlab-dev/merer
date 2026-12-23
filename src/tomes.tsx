// The tome list of a multi-volume book: reading marks and the list editor.
import { Fragment, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react'
import { type Tome, markAll, newTome, parseTomes, resizeTome, toggleChapter, tomeFull, tomeSize } from './books'
import { Dialog, Icon, Segmented, btnGhost, btnPrimary, inputCls } from './ui'
import { Sortable, useRow } from './sortable'

const digits = (s: string) => Number(s.replace(/\D/g, '').slice(0, 4)) || null
const enterBlurs = (e: KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && e.currentTarget.blur()

export const TomesHead = ({ children }: { children: ReactNode }) => (
  <div className="mb-2 flex items-center gap-2 border-b border-white/[0.08] pb-2"><h3 className="flex-1 text-[13px] font-semibold">Tomos</h3>{children}</div>
)

export function TomeGrid({ tomes, action, onChange }: { tomes: Tome[]; action: ReactNode; onChange: (t: Tome[]) => void }) {
  const groups = [...new Set(tomes.flatMap(t => (t.group ? [t.group] : [])))]
  const [group, setGroup] = useState(() => tomes.find(t => !tomeFull(t))?.group ?? groups[0])
  const [openId, setOpenId] = useState<string | null>(null)
  const put = (t: Tome) => onChange(tomes.map(x => (x.id === t.id ? t : x)))
  // Tomes added by hand have no group: they show under every tab rather than disappearing.
  const shown = groups.length > 1 ? tomes.filter(t => !t.group || t.group === group) : tomes
  return (
    <div>
      <TomesHead>
        {groups.length > 1 && <Segmented value={group ?? groups[0]} onChange={setGroup} options={groups.map(g => ({ value: g, label: `${g} ${tomes.filter(t => t.group === g).length}` }))} />}
        {action}
      </TomesHead>
      {/* Dense flow lets the tiles after an opened tome fill its row before the chapters. */}
      <div className="grid grid-flow-row-dense grid-cols-2 gap-1.5 sm:grid-cols-3">
        {shown.map(t => {
          const full = tomeFull(t), open = t.id === openId && !!t.chapters
          return (
            <Fragment key={t.id}>
              <button type="button" title={t.name} {...(t.chapters ? { 'aria-expanded': open } : { 'aria-pressed': full })}
                onClick={() => (t.chapters ? setOpenId(open ? null : t.id) : put(markAll(t, !full)))}
                className={`relative min-w-0 overflow-hidden rounded-[10px] px-2.5 pt-2 pb-2.5 text-left ${open ? 'bg-white/[0.1] ring-1 ring-iris/60 ring-inset' : 'bg-white/[0.035] hover:bg-white/[0.07]'}`}>
                <span className="flex items-center gap-1.5"><span className={`min-w-0 flex-1 truncate text-[13px] ${t.read.length ? 'font-medium' : 'text-white/70'}`}>{t.name}</span>{full && <Icon name="done" className="size-3.5 shrink-0 text-lagoon" />}</span>
                <span className="block text-[11px] text-ink-3 tabular-nums">{!t.chapters ? (full ? 'lido' : 'não lido') : t.read.length && !full ? `${t.read.length} de ${t.chapters} cap.` : `${t.chapters} cap.`}</span>
                <span aria-hidden className="absolute inset-x-0 bottom-0 h-[3px] bg-white/[0.05]"><span className="block h-full" style={{ width: `${(t.read.length / tomeSize(t)) * 100}%`, background: full ? 'var(--color-lagoon)' : 'var(--color-iris)' }} /></span>
              </button>
              {open && (
                <div role="group" aria-label={`Capítulos de ${t.name}`} className="col-span-full rounded-xl border border-white/[0.08] p-3">
                  <div className="mb-2.5 flex items-center gap-1 text-xs">
                    <b className="min-w-0 flex-1 truncate text-[13px] font-semibold">{t.name}</b>
                    <button type="button" onClick={() => put(markAll(t, false))} className="rounded-full px-2 py-1 text-ink-2 hover:bg-white/[0.07]">Limpar</button>
                    <button type="button" onClick={() => put(markAll(t, true))} className="rounded-full px-2 py-1 font-medium text-iris hover:bg-white/[0.07]">Marcar todos</button>
                  </div>
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(36px,1fr))] gap-1">
                    {Array.from({ length: tomeSize(t) }, (_, i) => i + 1).map(c => (
                      <button key={c} type="button" aria-label={`Capítulo ${c}`} aria-pressed={t.read.includes(c)} onClick={() => put(toggleChapter(t, c))}
                        className={`press h-9 rounded-lg text-xs tabular-nums ${t.read.includes(c) ? 'bg-iris font-semibold text-on' : 'bg-white/[0.05] text-white/60 hover:bg-white/[0.1]'}`}>{c}</button>
                    ))}
                  </div>
                </div>
              )}
            </Fragment>
          )
        })}
      </div>
    </div>
  )
}

export function TomeEditor({ tomes, onChange }: { tomes: Tome[]; onChange: (t: Tome[]) => void }) {
  const [name, setName] = useState('')
  const [chapters, setChapters] = useState('')
  const [deleting, setDeleting] = useState<Tome | null>(null)
  const put = (t: Tome) => onChange(tomes.map(x => (x.id === t.id ? t : x)))
  const remove = (t: Tome) => { onChange(tomes.filter(x => x.id !== t.id)); setDeleting(null) }
  const add = () => {
    if (!name.trim()) return
    onChange([...tomes, newTome(name.trim(), digits(chapters))])
    setName(''); setChapters('')
  }
  const onEnter = (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); add() } }
  const paste = (e: ClipboardEvent) => {
    const text = e.clipboardData.getData('text')
    if (!text.trim().includes('\n')) return
    e.preventDefault()
    onChange([...tomes, ...parseTomes(text)])
  }
  const move = (from: string, to: string) => {
    const next = [...tomes]
    const i = next.findIndex(t => t.id === from), j = next.findIndex(t => t.id === to)
    if (i < 0 || j < 0) return
    next.splice(j, 0, ...next.splice(i, 1))
    onChange(next)
  }
  return (
    <div className="space-y-1.5">
      <Sortable ids={tomes.map(t => t.id)} onMove={move}>
        {tomes.map(t => <Row key={t.id} tome={t} onChange={put} onRemove={() => (t.read.length ? setDeleting(t) : remove(t))} />)}
      </Sortable>
      {/* Leaving the pair of fields adds what was typed, so nothing is lost on "Adicionar livro". */}
      <div className="flex items-center gap-2" onBlur={e => !e.currentTarget.contains(e.relatedTarget) && add()}>
        <Icon name="plus" className="size-4 shrink-0 text-iris" />
        <input value={name} onChange={e => setName(e.target.value)} onKeyDown={onEnter} onPaste={paste} placeholder={tomes.length ? 'Próximo tomo' : 'Nome do primeiro tomo'} aria-label="Nome do novo tomo" className={`${inputCls} min-w-0 flex-1`} />
        <input value={chapters} onChange={e => setChapters(e.target.value.replace(/\D/g, ''))} onKeyDown={onEnter} inputMode="numeric" placeholder="cap." aria-label="Capítulos do novo tomo" className={`${inputCls} !w-16 shrink-0 text-center`} />
        <span className="w-8 shrink-0" />
      </div>
      <p className="pl-6 text-xs text-ink-3">Enter adiciona o próximo. Cole uma lista para criar vários, um por linha. Capítulos são opcionais.</p>
      {deleting && (
        <Dialog title="Apagar tomo" onClose={() => setDeleting(null)} footer={<>
          <button type="button" className={btnGhost} onClick={() => setDeleting(null)}>Cancelar</button>
          <button type="button" className={`${btnPrimary} !bg-coral`} onClick={() => remove(deleting)}>Apagar</button>
        </>}>
          <p className="text-sm text-ink-2">“{deleting.name}” já tem leitura marcada. Apagar o tomo apaga essa marcação.</p>
        </Dialog>
      )}
    </div>
  )
}

function Row({ tome, onChange, onRemove }: { tome: Tome; onChange: (t: Tome) => void; onRemove: () => void }) {
  const { ref, style, handle, dragging } = useRow(tome.id)
  return (
    <div ref={ref} style={style} className={`flex items-center gap-2 ${dragging ? 'relative z-10' : ''}`}>
      <button type="button" {...handle} aria-label={`Mover ${tome.name}`} className="w-4 shrink-0 cursor-grab touch-none text-center text-ink-4">⠿</button>
      {/* Committed on blur, so retyping a number does not wipe marks halfway through. */}
      <input key={tome.name} defaultValue={tome.name} aria-label="Nome do tomo" onKeyDown={enterBlurs}
        onBlur={e => { const n = e.target.value.trim(); if (n && n !== tome.name) onChange({ ...tome, name: n }); else e.target.value = tome.name }} className={`${inputCls} min-w-0 flex-1`} />
      <input key={`c${tome.chapters}`} defaultValue={tome.chapters ?? ''} inputMode="numeric" placeholder="cap." aria-label={`Capítulos de ${tome.name}`} onKeyDown={enterBlurs}
        onBlur={e => { const n = digits(e.target.value); if (n !== tome.chapters) onChange(resizeTome(tome, n)); else e.target.value = String(n ?? '') }} className={`${inputCls} !w-16 shrink-0 text-center`} />
      <button type="button" aria-label={`Apagar ${tome.name}`} onClick={onRemove} className="grid size-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-white/[0.06] hover:text-coral"><Icon name="trash" className="size-3.5" /></button>
    </div>
  )
}
