import { type ReactNode, useState } from 'react'
import { DragOverlay, useDroppable, type DragMoveEvent, type KeyboardCoordinateGetter } from '@dnd-kit/core'
import { type Task, type When, dropWhen, lanes, parseISO, toMin as min, today, WEEKDAYS } from './lib'
import { Board, useDrag } from './sortable'
import { QuickAdd, QuickAddModal, type Ctx } from './tasks'
import { Avatar, Icon, PALETTE, tint } from './ui'

const HOUR = 52
/** Minutes a task takes on the hour axis; null = no set time. Short ones still get half an hour of height. */
const block = (t: Task): [number, number] | null => {
  if (t.when?.kind === 'slot') return [min(t.when.from), Math.max(min(t.when.to), min(t.when.from) + 30)]
  if (t.when?.kind === 'time') return [min(t.when.time), min(t.when.time) + Math.max(t.durationMin ?? 30, 30)]
  return null
}
const hoursOf = (w: When) => w.kind === 'slot' ? `${w.from} – ${w.to}` : w.kind === 'time' ? w.time : ''
const dayName = (d: string) => parseISO(d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })
const GRAB = 'cursor-grab select-none [-webkit-touch-callout:none]'
const colorOf = (t: Task, ctx: Ctx) => ctx.state.projects.find(p => p.id === t.projectId)?.color ?? PALETTE.azure

function Chip({ task, ctx }: { task: Task; ctx: Ctx }) {
  const { ref, handle, dragging } = useDrag(task.id)
  const c = colorOf(task, ctx)
  return (
    <button ref={task.ghostOf ? undefined : ref} {...(task.ghostOf ? {} : handle)} type="button" onClick={() => ctx.open(task.ghostOf ?? task.id)}
      style={{ background: tint(c, 18) }}
      className={`flex min-h-7 w-full items-center gap-1.5 rounded-lg px-2 text-left text-xs text-white hover:brightness-125 ${task.ghostOf ? 'opacity-40' : GRAB} ${dragging ? 'opacity-30' : ''}`}>
      <span className="size-1.5 shrink-0 rounded-full" style={{ background: c }} /><span className="truncate">{task.title}</span>
    </button>
  )
}

function Event({ task, ctx, top, height, lane, of }: { task: Task; ctx: Ctx; top: number; height: number; lane: number; of: number }) {
  const { ref, handle, dragging } = useDrag(task.id)
  const ghost = !!task.ghostOf
  const c = colorOf(task, ctx)
  const hours = hoursOf(task.when!)
  const project = ctx.state.projects.find(p => p.id === task.projectId)
  const people = task.assignees.map(id => ctx.state.people.find(p => p.id === id)).filter(p => !!p)
  return (
    <button ref={ghost ? undefined : ref} {...(ghost ? {} : handle)} type="button" onClick={() => ctx.open(task.ghostOf ?? task.id)}
      aria-label={`${task.title}, ${hours}${ghost ? ', próxima repetição' : ''}`}
      style={{ position: 'absolute', top, height, left: `calc(${(lane / of) * 100}% + 3px)`, width: `calc(${100 / of}% - 6px)`, background: `color-mix(in srgb, ${c} 16%, var(--color-raised))`, borderColor: tint(c, 60) }}
      className={`overflow-hidden rounded-lg border px-2 py-0.5 text-left text-xs leading-4 text-white hover:brightness-125 ${ghost ? 'opacity-40' : GRAB} ${dragging ? 'opacity-30' : ''}`}>
      <span className={`block font-medium ${height < 72 ? 'truncate' : 'line-clamp-2'}`}>{task.title}</span>
      {height >= 56 && <span className="block text-ink-2 tabular-nums">{hours}</span>}
      {height >= 36 && <span className="flex items-center gap-1 text-[11px] text-ink-2">
        <span className="min-w-0 truncate">{project?.name}</span>
        <span className="ml-auto flex shrink-0 -space-x-1">{people.slice(0, 3).map(p => <Avatar key={p.id} person={p} size="size-4" bare />)}</span>
      </span>}
    </button>
  )
}

function Column({ date, children }: { date: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: date })
  return <div ref={setNodeRef} className={`relative min-w-[132px] flex-1 basis-0 border-l border-white/[0.08] ${isOver ? 'bg-iris/[0.07]' : ''}`}>{children}</div>
}

function DayCell({ date, children }: { date: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `dia:${date}` })
  return <div ref={setNodeRef} className={`min-h-9 min-w-[132px] flex-1 basis-0 space-y-1 border-l border-white/[0.08] p-1 ${isOver ? 'bg-iris/[0.07]' : ''}`}>{children}</div>
}

/** Arrows while holding a task: 15 min up or down, one day sideways. */
const arrows: KeyboardCoordinateGetter = (e, { currentCoordinates: { x, y }, context }) => {
  const w = context.over?.rect.width ?? 132
  const d = ({ ArrowUp: [0, -HOUR / 4], ArrowDown: [0, HOUR / 4], ArrowLeft: [-w, 0], ArrowRight: [w, 0] } as Record<string, number[]>)[e.code]
  if (!d) return
  e.preventDefault()
  return { x: x + d[0], y: y + d[1] }
}

/** Week grid: one column per day, timed tasks on the hour axis, the rest on top. Drag across days and hours to reschedule. */
export function Agenda({ ctx, days, late, windows, ghostsOn }: {
  ctx: Ctx; days: (readonly [string, Task[]])[]; late: Task[]; windows: Task[]; ghostsOn: (d: string) => Task[]
}) {
  const [adding, setAdding] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ task: Task; width: number; height: number; to: { d: string; when: When } | null } | null>(null)
  const t = today()
  if (!days.length) return <p className="py-6 text-sm text-white/40">Este período já passou. Use a seta para avançar ou “Ir para hoje”.</p>
  // Windows have their own strip above the grid.
  const cols = days.map(([d, list]) => {
    const all = [...list, ...ghostsOn(d)].filter(x => x.when!.kind !== 'window')
    const timed = all.filter(x => block(x))
    return { d, untimed: all.filter(x => !block(x)), timed, spans: timed.map(x => block(x)!) }
  })
  const spans = cols.flatMap(c => c.spans)
  const first = Math.floor(Math.min(8 * 60, ...spans.map(s => s[0])) / 60)
  const last = Math.min(24, Math.ceil(Math.max(20 * 60, ...spans.map(s => s[1])) / 60))
  const hours = Array.from({ length: last - first - 1 }, (_, i) => i + 1)
  const height = (last - first) * HOUR
  const y = (m: number) => ((m - first * 60) / 60) * HOUR
  // ponytail: the "now" line moves on the next render, add a timer if the page sits idle for long
  const now = new Date(), nowY = y(now.getHours() * 60 + now.getMinutes())

  /** Where the held task would land: the column gives the day, its top edge gives the time. */
  const target = ({ active, over }: Pick<DragMoveEvent, 'active' | 'over'>) => {
    const task = ctx.state.tasks.find(x => x.id === active.id), top = active.rect.current.translated?.top
    if (!task?.when || !over || top === undefined) return null
    const id = String(over.id), allDay = id.startsWith('dia:'), d = allDay ? id.slice(4) : id
    const minute = allDay ? null : Math.max(first * 60, Math.min(first * 60 + ((top - over.rect.top) / HOUR) * 60, last * 60 - 15))
    return { task, d, when: dropWhen(task.when, d, minute) }
  }
  const say = (e: Pick<DragMoveEvent, 'active' | 'over'>) => {
    const to = target(e)
    return to ? `${to.task.title}: ${dayName(to.d)}, ${hoursOf(to.when) || 'sem horário'}` : 'Fora da agenda'
  }
  const preview = drag?.to && block({ ...drag.task, when: drag.to.when })

  return (
    <Board keys={arrows}
      accessibility={{
        screenReaderInstructions: { draggable: 'Espaço pega a tarefa, setas mudam dia e horário, espaço solta, Esc cancela.' },
        announcements: { onDragStart: ({ active }) => `Movendo ${ctx.state.tasks.find(x => x.id === active.id)?.title ?? 'tarefa'}`, onDragOver: say, onDragEnd: say, onDragCancel: () => 'Movimento cancelado' },
      }}
      onDragStart={({ active, activatorEvent }) => {
        const task = ctx.state.tasks.find(x => x.id === active.id)
        const r = (activatorEvent.target as HTMLElement).closest('button')?.getBoundingClientRect()
        if (task) setDrag({ task, width: r?.width ?? 160, height: r?.height ?? 28, to: null })
      }}
      onDragMove={e => { const to = target(e); setDrag(v => v && { ...v, to }) }}
      onDragCancel={() => setDrag(null)}
      onDragEnd={e => {
        const to = target(e)
        setDrag(null)
        if (to && JSON.stringify(to.when) !== JSON.stringify(to.task.when)) ctx.dispatch({ type: 'update', id: to.task.id, patch: { when: to.when } })
      }}>
      <div className="board flex min-h-0 flex-1 flex-col pb-3">
        {(late.length > 0 || windows.length > 0) && <div className="mb-3 flex shrink-0 flex-col gap-2">
          {([['Atrasadas', late, 'text-coral'], ['Janelas', windows, 'text-azure']] as const).map(([label, list, tone]) => list.length > 0 && (
            <div key={label} className="flex items-center gap-2 overflow-x-auto">
              <span className={`w-[72px] shrink-0 text-xs font-semibold ${tone}`}>{label}</span>
              {list.map(x => <span key={x.id} className="w-52 shrink-0"><Chip task={x} ctx={ctx} /></span>)}
            </div>
          ))}
        </div>}
        <div className="min-h-[360px] flex-1 overflow-auto rounded-2xl border border-white/[0.08] bg-surface">
          <div className="sticky top-0 z-20 flex min-w-fit bg-surface">
            <div className="sticky left-0 z-10 w-12 shrink-0 border-b border-white/[0.08] bg-surface" />
            {cols.map(({ d }) => (
              <button key={d} type="button" onClick={() => setAdding(d)} aria-label={`Adicionar tarefa em ${parseISO(d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}`}
                className={`group flex h-10 min-w-[132px] flex-1 basis-0 items-center gap-1.5 border-b border-l border-white/[0.08] px-2.5 text-left text-xs font-semibold ${d === t ? 'text-iris' : 'text-white/75'}`}>
                <span className="first-letter:uppercase">{WEEKDAYS[parseISO(d).getDay()]} {parseISO(d).getDate()}</span>
                <Icon name="plus" className="ml-auto size-3.5 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
              </button>
            ))}
          </div>
          <div className="flex min-w-fit border-b border-white/[0.08]">
            <div className="sticky left-0 z-10 w-12 shrink-0 bg-surface pt-2 text-center text-[10px] text-ink-3">dia</div>
            {cols.map(c => <DayCell key={c.d} date={c.d}>{c.untimed.map(x => <Chip key={x.id} task={x} ctx={ctx} />)}</DayCell>)}
          </div>
          <div className="flex min-w-fit" style={{ height }}>
            <div className="sticky left-0 z-10 w-12 shrink-0 bg-surface">
              {hours.map(h => <span key={h} className="absolute right-2 -translate-y-1/2 text-[11px] text-ink-3 tabular-nums" style={{ top: h * HOUR }}>{String(first + h).padStart(2, '0')}:00</span>)}
            </div>
            {cols.map(c => {
              const at = lanes(c.spans)
              return (
                <Column key={c.d} date={c.d}>
                  {hours.map(h => <span key={h} aria-hidden className="absolute inset-x-0 border-t border-white/[0.06]" style={{ top: h * HOUR }} />)}
                  {c.timed.map((x, i) => <Event key={x.id} task={x} ctx={ctx} top={y(c.spans[i][0])} height={Math.max(24, y(c.spans[i][1]) - y(c.spans[i][0]) - 2)} {...at[i]} />)}
                  {drag && preview && drag.to!.d === c.d && <span aria-hidden className="pointer-events-none absolute inset-x-[3px] z-10 overflow-hidden rounded-lg border border-dashed border-iris bg-iris/[0.12] px-2 py-0.5 text-[11px] font-semibold leading-4 text-white tabular-nums" style={{ top: y(preview[0]), height: Math.max(24, y(preview[1]) - y(preview[0]) - 2) }}>{hoursOf(drag.to!.when)}</span>}
                  {c.d === t && nowY > 0 && nowY < height && <span aria-hidden className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-coral" style={{ top: nowY }} />}
                </Column>
              )
            })}
          </div>
        </div>
        <DragOverlay dropAnimation={null}>
          {drag && <div className="cursor-grabbing overflow-hidden rounded-lg border px-2 py-0.5 text-xs font-medium leading-5 text-white shadow-[0_16px_32px_-12px_rgba(0,0,0,.9)]"
            style={{ width: drag.width, height: drag.height, borderColor: tint(colorOf(drag.task, ctx), 60), background: `color-mix(in srgb, ${colorOf(drag.task, ctx)} 24%, var(--color-raised))` }}>
            {/* The held card sits on top of the drop preview, so it carries the new time itself. */}
            <span className={drag.height < 40 ? 'flex gap-1.5' : 'block'}>
              {drag.to && <span className="block shrink-0 font-semibold tabular-nums">{hoursOf(drag.to.when) || 'Sem horário'}</span>}
              <span className="block min-w-0 truncate">{drag.task.title}</span>
            </span>
          </div>}
        </DragOverlay>
        {adding && <QuickAddModal onClose={() => setAdding(null)}><QuickAdd ctx={ctx} date={adding} autoFocus onDone={() => setAdding(null)} /></QuickAddModal>}
      </div>
    </Board>
  )
}
