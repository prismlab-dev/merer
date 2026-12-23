// The side panel that sets a saved view's rules. It shows only what was picked; "Adicionar" opens the rest.
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { type Priority, type SavedView, type ViewDue, type ViewGroup, type ViewSort, type ViewStatus, WEEKDAYS, viewGroup, viewTasks } from './lib'
import { ColorField, Popover, Select, type Opt } from './controls'
import type { Ctx } from './tasks'
import { Avatar, Icon, PRIORITY, Segmented, btnGhost, btnPrimary, colorFor, inputCls, projectIcon } from './ui'
import { DUE, GROUP, SORT, STATUS, viewColor, viewWords } from './viewText'

type Key = 'projects' | 'people' | 'tags' | 'priorities'
type Mode = 'in' | 'ex' | null
type Value = string | number
interface Item { value: Value; label: string; mark?: ReactNode }

const SHOWN = 4
const opts = <K extends string>(m: Record<K, string>, skip: K[] = []): Opt<K>[] =>
  (Object.keys(m) as K[]).filter(k => !skip.includes(k)).map(k => ({ value: k, label: m[k][0].toUpperCase() + m[k].slice(1) }))
const dot = (color: string) => <span className="size-2 shrink-0 rounded-[2px]" style={{ background: color }} />

/** The rules with `value` moved to one side, or to none: it is never on both. */
export function setRule(v: SavedView, key: Key, value: Value, mode: Mode): Partial<SavedView> {
  const without = (list: Value[] = []) => list.filter(x => x !== value)
  const inc = without(v[key]), exc = without(v.not?.[key])
  if (mode === 'in') inc.push(value)
  if (mode === 'ex') exc.push(value)
  return { [key]: inc, not: { ...v.not, [key]: exc } }
}

function Side({ mode, label, onChange }: { mode: Mode; label: string; onChange: (m: Mode) => void }) {
  const btn = (m: 'in' | 'ex', text: string, on: string) => (
    <button type="button" aria-pressed={mode === m} aria-label={`${text} ${label}`} onClick={() => onChange(mode === m ? null : m)}
      className={`rounded-[7px] px-2.5 py-1 text-[11.5px] transition-colors max-sm:h-10 ${mode === m ? on : 'text-ink-3 hover:text-white'}`}>{text}</button>
  )
  return <span className="flex shrink-0 gap-0.5 rounded-[9px] bg-canvas p-0.5">{btn('in', 'Incluir', 'bg-white/[0.14] text-white')}{btn('ex', 'Excluir', 'bg-coral/20 font-semibold text-coral')}</span>
}

const Name = ({ item, out }: { item: Item; out: boolean }) => <>
  {item.mark}<span title={item.label} className={`min-w-0 flex-1 truncate ${out ? 'text-coral line-through' : ''}`}>{item.label}</span>
</>

function AddMenu({ noun, items, modeOf, count, onSet }: { noun: string; items: Item[]; modeOf: (v: Value) => Mode; count: (v: Value) => number; onSet: (v: Value, m: Mode) => void }) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null)
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const shown = items.filter(i => i.label.toLowerCase().includes(q.trim().toLowerCase()))
  const close = () => { setOpen(false); setQ('') }
  return (
    <>
      <button ref={setAnchor} type="button" aria-haspopup="dialog" aria-expanded={open} aria-label={`Adicionar ${noun}`} onClick={() => open ? close() : setOpen(true)}
        className="flex h-6 shrink-0 items-center gap-1 rounded-[7px] bg-white/[0.07] px-2 text-xs text-ink-2 hover:text-white aria-expanded:text-white aria-expanded:outline-2 aria-expanded:outline-iris max-sm:h-11 max-sm:px-3.5">
        <Icon name="plus" className="size-3" />Adicionar
      </button>
      <Popover anchor={anchor} open={open} onClose={close} width={340} sheet>
        <div role="dialog" aria-label={`Adicionar ${noun}`} className="p-2 max-sm:pb-6">
          <input autoFocus className={inputCls} placeholder={`Buscar ${noun}…`} aria-label={`Buscar ${noun}`} value={q} onChange={e => setQ(e.target.value)} />
          <div className="mt-1.5 max-h-[min(20rem,50vh)] overflow-y-auto">
            {shown.map(i => {
              const mode = modeOf(i.value)
              return (
                <div key={i.value} className="flex min-h-9 items-center gap-2.5 rounded-[8px] pr-1 pl-2 text-sm hover:bg-white/[0.05]">
                  <Name item={i} out={mode === 'ex'} />
                  <span className="text-xs text-ink-3 tabular-nums">{count(i.value)}</span>
                  <Side mode={mode} label={i.label} onChange={m => onSet(i.value, m)} />
                </div>
              )
            })}
            {!shown.length && <p className="px-2 py-3 text-sm text-ink-3">Nada encontrado</p>}
          </div>
          <p className="mt-1.5 border-t border-white/[0.06] px-2 pt-2 text-[11.5px] text-ink-3">Clicar de novo no lado marcado tira a regra.</p>
        </div>
      </Popover>
    </>
  )
}

export function ViewPanel({ v, set, ctx, team, isNew, gone, count, onSave, onClose }: {
  v: SavedView; set: (p: Partial<SavedView>) => void; ctx: Ctx; team?: string; isNew: boolean; gone: boolean; count: string; onSave: () => void; onClose: () => void
}) {
  const { state } = ctx
  const [all, setAll] = useState<Key[]>([]) // sections showing every rule
  const [more, setMore] = useState(false) // phone: status, date and display start folded
  const group = viewGroup(v)

  // On wide screens the page shrinks beside the panel instead of hiding under it.
  useEffect(() => {
    document.body.classList.add('with-panel')
    return () => document.body.classList.remove('with-panel')
  }, [])

  const section = (key: Key, title: string, noun: string, any: string, known: Item[], lost: (x: Value) => Item, extra?: ReactNode) => {
    const inc: Value[] = v[key], exc: Value[] = v.not?.[key] ?? []
    const picked = [...inc, ...exc]
    // Picked but gone (deleted, left the team): still listed, so it can be unpicked.
    const items = [...known, ...picked.filter(x => !known.some(i => i.value === x)).map(lost)]
    const rules = picked.map(x => items.find(i => i.value === x)!)
    const modeOf = (x: Value): Mode => inc.includes(x) ? 'in' : exc.includes(x) ? 'ex' : null
    // How many tasks carry each value, under every other rule of the view.
    let pool: ReturnType<typeof viewTasks> | undefined
    const has = (x: Value) => {
      pool ??= viewTasks({ ...v, [key]: [], not: { ...v.not, [key]: [] } }, state.tasks, undefined, true)
      return pool.filter(t => key === 'projects' ? t.projectId === x : key === 'priorities' ? t.priority === x
        : key === 'tags' ? t.tags.includes(x as string) : x ? t.assignees.includes(x as string) : !t.assignees.length).length
    }
    const onSet = (x: Value, m: Mode) => set(setRule(v, key, x, m))
    return (
      <section aria-label={title} className="border-b border-white/[0.06] py-2.5">
        <div className="flex min-h-6 items-center gap-2">
          <h3 className="mr-auto font-semibold">{title}</h3>
          {extra}
          {!picked.length && <span className="text-xs text-ink-3">{any}</span>}
          <AddMenu noun={noun} items={items} modeOf={modeOf} count={has} onSet={onSet} />
        </div>
        {(all.includes(key) ? rules : rules.slice(0, SHOWN)).map(i => (
          <div key={i.value} className="mt-1 flex min-h-9 items-center gap-2.5">
            <Name item={i} out={modeOf(i.value) === 'ex'} />
            <Side mode={modeOf(i.value)} label={i.label} onChange={m => onSet(i.value, m)} />
            <button type="button" aria-label={`Tirar ${i.label}`} onClick={() => onSet(i.value, null)} className="grid size-6 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-white/[0.06] hover:text-white max-sm:size-10"><Icon name="x" className="size-3.5" /></button>
          </div>
        ))}
        {rules.length > SHOWN && !all.includes(key) && <button type="button" onClick={() => setAll([...all, key])} className="pt-1 text-xs text-ink-2 hover:text-white">+ {rules.length - SHOWN} regras · mostrar todas</button>}
      </section>
    )
  }

  const tags = [...new Set([...state.tasks.flatMap(t => t.tags), ...Object.keys(state.tagColors ?? {})])].sort()
  const label = (name: string, field: ReactNode) => <div className="min-w-0"><span className="mb-1 block text-xs text-ink-3">{name}</span>{field}</div>

  return createPortal(
    <aside role="dialog" aria-label={isNew ? 'Nova visualização' : 'Configurar visualização'} onKeyDown={e => e.key === 'Escape' && onClose()}
      className="rise fixed inset-y-0 right-0 z-[45] flex w-full flex-col border-l border-white/[0.08] bg-surface text-[13px] text-white sm:w-[380px]">
      <header className="flex items-center justify-between px-5 pt-4 pb-1">
        <h2 className="text-[15px] font-semibold">{isNew ? 'Nova visualização' : 'Configurar visualização'}</h2>
        <button type="button" aria-label="Fechar" onClick={onClose} className="grid size-8 place-items-center rounded-full text-ink-2 hover:bg-white/[0.06] hover:text-white"><Icon name="x" /></button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
        {gone && <p role="alert" className="mt-2 rounded-[10px] border border-saffron/50 bg-saffron/10 p-3 leading-5">Esta visualização foi apagada por outra pessoa enquanto você editava. Suas regras continuam aqui.</p>}
        <div className="mt-2 flex items-center gap-2">
          <input autoFocus={isNew} className={inputCls} aria-label="Nome da visualização" placeholder={viewWords(v, state).name} value={v.name} onChange={e => set({ name: e.target.value })} onKeyDown={e => e.key === 'Enter' && onSave()} />
          <div className="w-36 shrink-0"><ColorField value={viewColor(v, state)} onChange={color => set({ color })} ariaLabel="Cor do ícone" /></div>
        </div>
        {section('projects', 'Projetos', 'projeto', 'qualquer',
          state.projects.map(p => ({ value: p.id, label: p.name, mark: <span className="shrink-0" style={{ color: p.color }}><Icon name={projectIcon(p, !!team)} className="size-3.5" /></span> })),
          x => ({ value: x, label: 'Projeto removido' }))}
        {section('tags', 'Etiquetas', 'etiqueta', 'qualquer', tags.map(g => ({ value: g, label: g, mark: dot(colorFor(g)) })), x => ({ value: x, label: String(x), mark: dot(colorFor(String(x))) }),
          v.tags.length > 1 && <Segmented value={v.tagMode} options={[{ value: 'all', label: 'Com todas' }, { value: 'any', label: 'Com alguma' }]} onChange={tagMode => set({ tagMode })} />)}
        {(state.people.length > 0 || v.people.length > 0 || !!v.not?.people?.length) && section('people', 'Responsáveis', 'pessoa', 'qualquer pessoa',
          [{ value: '', label: 'Sem responsável' }, ...state.people.map(p => ({ value: p.id, label: p.name, mark: <Avatar person={p} bare /> }))],
          x => ({ value: x, label: `${String(x).split('@')[0]} (saiu do time)` }))}
        {section('priorities', 'Prioridade', 'prioridade', 'qualquer',
          ([1, 2, 3, 4] as Priority[]).map(p => ({ value: p, label: PRIORITY[p].label, mark: <span className="shrink-0" style={{ color: PRIORITY[p].color }}><Icon name={PRIORITY[p].icon} className="size-3.5" /></span> })),
          x => ({ value: x, label: String(x) }))}

        <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="flex min-h-11 w-full items-center justify-between font-semibold sm:hidden">
          Situação, data e exibição<Icon name="chevron" className={`size-4 text-ink-3 ${more ? 'rotate-90' : ''}`} />
        </button>
        <div className={`grid grid-cols-2 gap-2.5 pt-3 ${more ? '' : 'max-sm:hidden'}`}>
          {label('Situação', <Select<ViewStatus> ariaLabel="Situação" value={v.status} options={opts(STATUS)} onChange={status => set({ status })} />)}
          {label('Data', <Select<ViewDue> ariaLabel="Data" value={v.due} options={opts(DUE)} onChange={due => set({ due })} />)}
          <div className="col-span-2">{label('Layout', <Segmented value={v.layout} options={[{ value: 'list', label: 'Lista vertical' }, { value: 'board', label: 'Colunas' }, { value: 'table', label: 'Tabela por dia' }]} onChange={layout => set({ layout })} />)}</div>
          {v.layout === 'table' && <div className="col-span-2 space-y-2">
            <span className="block text-xs text-ink-3">Dias</span>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5, 6, 0].map(i => {
                const on = !!v.weekdays?.includes(i)
                return <button key={i} type="button" aria-pressed={on} aria-label={WEEKDAYS[i]} onClick={() => set({ weekdays: on ? v.weekdays!.filter(x => x !== i) : [...(v.weekdays ?? []), i] })}
                  className={`h-8 flex-1 rounded-[8px] text-xs ${on ? 'bg-iris text-on' : 'bg-white/[0.04] text-white/50 hover:text-white'}`}>{WEEKDAYS[i].slice(0, 3)}</button>
              })}
            </div>
            <Segmented value={v.flip ? 'rows' : 'cols'} options={[{ value: 'cols', label: 'Dias nas colunas' }, { value: 'rows', label: 'Dias nas linhas' }]} onChange={x => set({ flip: x === 'rows' })} />
            <p className="text-xs text-white/40">{v.weekdays?.length ? 'Mostra estes dias da semana atual.' : 'Nenhum marcado: os próximos 7 dias a partir de hoje.'}</p>
          </div>}
          {label({ list: 'Agrupamento', board: 'Colunas', table: v.flip ? 'Colunas' : 'Linhas' }[v.layout], <Select<ViewGroup> ariaLabel="Agrupamento" value={group} onChange={g => set({ group: g })}
            options={opts(GROUP, [...(v.layout !== 'list' ? ['none' as const] : []), ...(v.layout === 'table' ? ['date' as const] : []), ...(v.projects.length === 1 ? [] : ['section' as const])])} />)}
          {label('Ordem', <Select<ViewSort> ariaLabel="Ordem" value={v.sort} options={opts(SORT)} onChange={sort => set({ sort })} />)}
        </div>
      </div>
      <footer className="flex items-center justify-end gap-2 border-t border-white/[0.06] px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <span className="mr-auto text-xs text-ink-3 tabular-nums">{count}{team && <span className="block">Vale para todo o time</span>}</span>
        <button type="button" className={btnGhost} onClick={onClose}>{gone ? 'Descartar' : 'Cancelar'}</button>
        <button type="button" className={btnPrimary} onClick={onSave}>{gone ? 'Salvar como nova' : isNew ? 'Criar' : 'Salvar'}</button>
      </footer>
    </aside>,
    document.body,
  )
}
