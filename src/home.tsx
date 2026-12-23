import { useEffect, useState, type ReactNode } from 'react'
import { type Task, addDays, blockers, diffDays, fmtDay, fmtDuration, isDone, parseISO, span, today, WEEKDAYS } from './lib'
import { GlyphButton, type Ctx } from './tasks'
import { Icon, PALETTE, tint } from './ui'
import type { View } from './views'

// ---------- pomodoro: persisted so it keeps running while you navigate ----------
const FOCUS = 25 * 60, BREAK = 5 * 60
interface Pomo { mode: 'focus' | 'break'; endsAt: number | null; left: number; date: string; count: number }
const POMO_KEY = 'silus-pomo'
function loadPomo(): Pomo {
  const fresh: Pomo = { mode: 'focus', endsAt: null, left: FOCUS, date: today(), count: 0 }
  try {
    const p = JSON.parse(localStorage.getItem(POMO_KEY) ?? 'null') as Pomo | null
    if (p) return p.date === today() ? p : { ...p, date: today(), count: 0 }
  } catch { /* storage unavailable */ }
  return fresh
}

function usePomodoro() {
  const [p, setP] = useState(loadPomo)
  const [now, setNow] = useState(Date.now)
  useEffect(() => { try { localStorage.setItem(POMO_KEY, JSON.stringify(p)) } catch { /* ignore */ } }, [p])
  useEffect(() => {
    if (!p.endsAt) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [p.endsAt])
  const left = p.endsAt ? Math.max(0, Math.round((p.endsAt - now) / 1000)) : p.left
  useEffect(() => {
    if (p.endsAt && left === 0) setP(x => x.mode === 'focus'
      ? { ...x, mode: 'break', endsAt: null, left: BREAK, count: x.count + 1 }
      : { ...x, mode: 'focus', endsAt: null, left: FOCUS })
  }, [left, p.endsAt])
  const total = p.mode === 'focus' ? FOCUS : BREAK
  return {
    ...p, left, total, running: !!p.endsAt,
    toggle: () => setP(x => x.endsAt ? { ...x, endsAt: null, left } : { ...x, endsAt: Date.now() + x.left * 1000 }),
    reset: () => setP(x => ({ ...x, endsAt: null, left: x.mode === 'focus' ? FOCUS : BREAK })),
    skip: () => setP(x => ({ ...x, endsAt: null, mode: x.mode === 'focus' ? 'break' : 'focus', left: x.mode === 'focus' ? BREAK : FOCUS })),
  }
}

// ---------- pieces ----------
function Heading({ children }: { children: ReactNode }) {
  return <h2 className="mt-[22px] mb-1.5 border-b border-line pb-1.5 text-[13px] font-semibold">{children}</h2>
}

/** Two-line row: title over what matters about it here, project on the right. */
function HomeRow({ task, ctx, meta, tone = 'text-ink-2' }: { task: Task; ctx: Ctx; meta?: string; tone?: string }) {
  const project = ctx.state.projects.find(p => p.id === task.projectId)
  return (
    <div role="button" tabIndex={0} onClick={() => ctx.open(task.id)} onKeyDown={e => e.key === 'Enter' && e.target === e.currentTarget && ctx.open(task.id)}
      className="flex cursor-pointer items-start gap-3 border-b border-white/[0.07] px-2 py-[11px] hover:bg-white/[0.035]">
      <GlyphButton task={task} ctx={ctx} />
      <div className="min-w-0 flex-1">
        <div className="text-sm leading-5 break-words">{task.title}</div>
        {meta && <div className={`mt-[3px] truncate text-xs leading-4 tabular-nums ${tone}`}>{meta}</div>}
      </div>
      {project && (
        <span className="flex max-w-32 shrink-0 items-center gap-[7px] text-xs leading-5 text-ink-2">
          <span aria-hidden className="size-[7px] shrink-0 rounded-[2px]" style={{ background: project.color }} />
          <span className="truncate">{project.name}</span>
        </span>
      )}
    </div>
  )
}

const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
const startOf = (w: Task['when']) => (w ? span(w)[0] + (w.kind === 'time' ? w.time : w.kind === 'slot' ? w.from : '') : '')
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function HomeView({ ctx, go }: { ctx: Ctx; go: (v: View) => void }) {
  const { state } = ctx
  const t = today()
  const roots = state.tasks.filter(x => !x.parentId)
  const open = roots.filter(x => !isDone(x.status))
  const doneOn = (d: string) => roots.filter(x => x.completedAt && x.completedAt.slice(0, 10) === d).length

  const overdue = open.filter(x => (x.when && span(x.when)[1] < t) || (x.deadline && x.deadline < t))
    .sort((a, b) => a.priority - b.priority)
  const late = new Set(overdue.map(x => x.id))
  const planned = open.filter(x => !late.has(x.id) && ((x.when && span(x.when)[0] === t) || x.deadline === t))
    .sort((a, b) => (startOf(a.when) || '9') < (startOf(b.when) || '9') ? -1 : 1)
  const appts = open.filter(x => x.when && (x.when.kind === 'time' || x.when.kind === 'slot') && x.when.date >= t)
    .sort((a, b) => (startOf(a.when) < startOf(b.when) ? -1 : 1)).slice(0, 4)

  // Daily / weekly progress (week = monday → sunday).
  const doneToday = doneOn(t)
  const dayGoal = doneToday + planned.length + overdue.length
  const dow = (parseISO(t).getDay() + 6) % 7
  const week = Array.from({ length: 7 }, (_, i) => addDays(t, i - dow))
  const perDay = week.map(doneOn)
  const weekDone = perDay.reduce((a, b) => a + b, 0)
  const weekOpen = open.filter(x => x.when && span(x.when)[0] <= week[6]).length
  const maxDay = Math.max(1, ...perDay)

  const metaOf = (x: Task) => {
    const w = x.when
    const blocker = blockers(x, state.tasks)[0]
    return [
      w?.kind === 'time' ? w.time : w?.kind === 'slot' ? `${w.from}–${w.to}` : '',
      x.durationMin ? fmtDuration(x.durationMin) : '',
      x.status.kind === 'progress' ? `${x.status.value}%` : x.status.kind === 'stages' ? x.status.stages[x.status.current] : '',
      x.deadline === t ? 'Prazo hoje' : '',
      blocker ? `Aguardando ${blocker.title}` : '',
    ].filter(Boolean).join(' · ')
  }
  const lateMeta = (x: Task) => {
    const end = x.deadline && x.deadline < t ? x.deadline : span(x.when!)[1]
    return `Venceu há ${plural(diffDays(end, t), 'dia', 'dias')}`
  }
  // Only the next timed task is highlighted.
  const nextId = planned.find(x => x.when?.kind === 'time' || x.when?.kind === 'slot')?.id

  // Next actions: what is not already in today's list above.
  const freed = new Map<string, Task[]>()
  for (const x of open) for (const b of blockers(x, state.tasks)) freed.set(b.id, [...(freed.get(b.id) ?? []), x])
  const blocking = state.tasks.filter(x => freed.has(x.id) && !late.has(x.id)).sort((a, b) => a.priority - b.priority).slice(0, 3)
  const soon = open.filter(x => x.deadline && !late.has(x.id) && !planned.includes(x) && !freed.has(x.id) && diffDays(t, x.deadline) <= 3).slice(0, 3)
  const inbox = open.filter(x => x.projectId === 'inbox').length

  const tip = (color: string, verb: string, why: string) => (
    <p className="mt-2 text-xs text-ink-2"><b style={{ color }}>{verb}</b> {why}</p>
  )
  const apptDay = (date: string) => {
    const n = diffDays(t, date)
    if (n === 0) return ''
    if (n > 6) return `${fmtDay(date)} `
    const wd = WEEKDAYS[parseISO(date).getDay()]
    return `${wd[0].toUpperCase()}${wd.slice(1)} `
  }

  const h = new Date().getHours()
  const hello = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
  const minutes = planned.reduce((s, x) => s + (x.durationMin ?? 0), 0)
  const summary = [
    plural(planned.length, 'tarefa para hoje', 'tarefas para hoje'),
    overdue.length ? plural(overdue.length, 'atrasada', 'atrasadas') : '',
    minutes ? `${fmtDuration(minutes)} de trabalho planejado` : '',
  ].filter(Boolean).join(', ') + (dayGoal ? `. ${doneToday} de ${dayGoal} feitas.` : '.')

  return (
    <div className="grid grid-cols-1 items-start gap-10 xl:grid-cols-[minmax(0,760px)_300px] xl:justify-between">
      <div className="min-w-0">
        <h1 className="text-[30px] leading-tight font-semibold tracking-[-0.02em]">{hello}.</h1>
        <p className="mt-1 text-[13px] text-ink-2 first-letter:uppercase">{parseISO(t).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}.</p>
        <button type="button" onClick={() => go({ kind: 'today' })} className="mt-5 block w-full text-left">
          {dayGoal > 0 && (
            <span aria-hidden className="mb-2 flex h-1 gap-[2px]">
              {Array.from({ length: dayGoal }, (_, i) => (
                <span key={i} className="flex-1 bg-line" style={{ background: i < doneToday ? PALETTE.lagoon : i < doneToday + overdue.length ? PALETTE.coral : undefined }} />
              ))}
            </span>
          )}
          <span className="block text-[13px] text-ink-2 tabular-nums">{summary}</span>
        </button>

        <Heading>Planejadas para hoje</Heading>
        {planned.length
          ? planned.map(x => <HomeRow key={x.id} task={x} ctx={ctx} meta={metaOf(x)} tone={x.id === nextId ? 'text-lagoon' : undefined} />)
          : <p className="px-2 py-3 text-[13px] text-ink-3">Nada planejado para hoje.</p>}

        <Heading>Próximas ações</Heading>
        {overdue.length > 0 && <>
          {tip(PALETTE.coral, 'Resolva', overdue.length === 1 ? 'a tarefa que passou do dia' : `as ${overdue.length} tarefas que passaram do dia`)}
          {overdue.slice(0, 5).map(x => <HomeRow key={x.id} task={x} ctx={ctx} meta={lateMeta(x)} tone="text-coral" />)}
          {overdue.length > 5 && <button type="button" onClick={() => go({ kind: 'today' })} className="px-2 py-2 text-xs text-ink-2 hover:text-white">Ver mais {overdue.length - 5} em Hoje</button>}
        </>}
        {blocking.length > 0 && <>
          {tip(PALETTE.saffron, 'Destrave', 'outras tarefas esperam por estas')}
          {blocking.map(x => <HomeRow key={x.id} task={x} ctx={ctx} meta={`Libera: ${freed.get(x.id)!.map(y => y.title).join(', ')}`} />)}
        </>}
        {soon.length > 0 && <>
          {tip(PALETTE.azure, 'Adiante', 'prazos nos próximos 3 dias')}
          {soon.map(x => <HomeRow key={x.id} task={x} ctx={ctx} meta={`Prazo ${fmtDay(x.deadline!).toLowerCase()}`} />)}
        </>}
        {inbox > 2 && (
          <button type="button" onClick={() => go({ kind: 'project', id: 'inbox' })} className="mt-3 block text-xs text-ink-2 hover:text-white">
            <b style={{ color: PALETTE.azure }}>Organize</b> as {inbox} tarefas da Entrada
          </button>
        )}
        {!overdue.length && !blocking.length && !soon.length && inbox <= 2 && <p className="px-2 py-3 text-[13px] text-ink-3">Tudo em dia. Planeje o dia de amanhã.</p>}
      </div>

      <aside className="min-w-0">
        <Heading>Progresso de hoje</Heading>
        <p className="text-[32px] font-semibold tabular-nums">{doneToday}<span className="text-lg text-ink-3">/{dayGoal}</span></p>
        <div role="img" aria-label={`Concluídas por dia nesta semana: ${perDay.join(', ')}`} className="mt-3 mb-1.5 flex h-16 items-end gap-1.5">
          {week.map((day, i) => (
            <span key={day} className="flex-1 rounded-md" style={{ height: `${Math.max(4, (perDay[i] / maxDay) * 85)}%`, background: day === t ? PALETTE.lagoon : tint(PALETTE.lagoon, 40) }} />
          ))}
        </div>
        <p className="text-[13px] text-ink-2 tabular-nums">{plural(weekDone, 'concluída', 'concluídas')} nesta semana, {plural(weekOpen, 'aberta', 'abertas')}</p>

        <Heading>Próximos compromissos</Heading>
        {appts.length ? appts.map(a => {
          const w = a.when as Extract<Task['when'], { kind: 'time' | 'slot' }>
          return (
            <button key={a.id} type="button" onClick={() => ctx.open(a.id)} className="flex w-full gap-3.5 rounded-[10px] py-[7px] text-left text-[13.5px] hover:bg-white/[0.035]">
              <b className="w-[70px] shrink-0 font-semibold text-azure tabular-nums">{apptDay(w.date)}{w.kind === 'time' ? w.time : w.from}</b>
              <span className="min-w-0 flex-1 truncate">{a.title}</span>
            </button>
          )
        }) : <p className="py-[7px] text-[13px] text-ink-3">Nenhum compromisso com horário.</p>}

        <Heading><button type="button" onClick={() => go({ kind: 'notes' })} className="hover:text-iris">Anotações</button></Heading>
        {state.notes.filter(n => n.pinned).slice(0, 4).map(n => (
          <button key={n.id} type="button" onClick={() => go({ kind: 'notes', focus: n.id })} className="mt-2 block w-full rounded-[10px] bg-raised px-3 py-2.5 text-left hover:brightness-125">
            <span className="line-clamp-4 text-[13px] leading-[19px] break-words whitespace-pre-line">{n.text}</span>
          </button>
        ))}
        {!state.notes.some(n => n.pinned) && <p className="py-[7px] text-[13px] text-ink-3">Fixe uma anotação para vê-la aqui.</p>}
      </aside>
    </div>
  )
}

export function PomodoroView({ ctx }: { ctx: Ctx }) {
  const pomo = usePomodoro()
  const t = today()
  const next = ctx.state.tasks.filter(x => !x.parentId && !isDone(x.status) && x.when && x.when.kind !== 'window' && span(x.when)[0] === t && !blockers(x, ctx.state.tasks).length)
    .sort((a, b) => a.priority - b.priority)[0]
  const R = 46, C = 2 * Math.PI * R
  const color = pomo.mode === 'focus' ? PALETTE.iris : PALETTE.lagoon
  const btn = 'press inline-flex min-h-11 items-center gap-2 rounded-full border border-white/[0.1] px-4 text-sm text-ink-2 hover:bg-white/[0.06] hover:text-white'
  return (
    <>
      <div className="rise mx-auto flex max-w-md flex-col items-center pt-2 sm:pt-6">
        <h1 className="text-[30px] font-semibold tracking-[-0.025em]">Pomodoro</h1>
        <p className="mt-1 mb-8 text-sm text-ink-2 tabular-nums">{pomo.count} hoje, {pomo.count * 25} min de foco</p>
        <div className="relative size-72 sm:size-80">
          <svg viewBox="0 0 100 100" className="size-full" aria-hidden>
            <circle cx="50" cy="50" r={R} fill="none" stroke="rgb(from var(--color-white) r g b / .06)" strokeWidth={2.5} />
            <circle cx="50" cy="50" r={R} fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" transform="rotate(-90 50 50)"
              strokeDasharray={C} strokeDashoffset={C * (pomo.left / pomo.total)} style={{ transition: 'stroke-dashoffset 1s linear, stroke .2s ease' }} />
          </svg>
          <div className="absolute inset-0 grid place-content-center text-center">
            <div className="text-6xl font-semibold tracking-[-0.03em] tabular-nums" role="timer" aria-live="off">{mmss(pomo.left)}</div>
            <div className="mt-1 text-sm" style={{ color }}>{pomo.mode === 'focus' ? 'Foco' : 'Pausa'}</div>
          </div>
        </div>
        {next && <button type="button" onClick={() => ctx.open(next.id)} className="mt-5 max-w-full truncate text-[15px] text-ink-2 hover:text-white">A seguir: {next.title}</button>}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button type="button" onClick={pomo.reset} className={btn}><Icon name="reset" className="size-4" />Reiniciar</button>
          <button type="button" onClick={pomo.toggle}
            className="press inline-flex items-center gap-2 rounded-full px-7 py-3 text-base font-medium text-on hover:brightness-110" style={{ background: color }}>
            <Icon name={pomo.running ? 'pause' : 'play'} className="size-4" />{pomo.running ? 'Pausar' : 'Iniciar'}
          </button>
          <button type="button" onClick={pomo.skip} className={btn}><Icon name="skip" className="size-4" />Pular etapa</button>
        </div>
        <p className="mt-6 text-sm text-white/40">25 min de foco, 5 min de pausa.</p>
      </div>
    </>
  )
}
