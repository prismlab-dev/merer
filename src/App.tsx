import { useCallback, useEffect, useState, type ComponentProps } from 'react'
import { type Task, isDone, projectMembers, span, today, uid, viewTasks } from './lib'
import { type Action, type State, type Team, useStore, useTeams } from './store'
import { ColorField, Tip } from './controls'
import { QuickAdd, QuickAddModal, type Ctx } from './tasks'
import { ProjectPeople, TeamView, TeamsView } from './teams'
import { Sortable, useRow } from './sortable'
import { TaskDetail } from './TaskDetail'
import { HomeView, PomodoroView } from './home'
import { NotesView } from './notes'
import { LibraryView } from './library'
import { SettingsDialog, bgProps, useLook } from './settings'
import { Avatar, Dialog, Icon, Logo, PALETTE, PROJECT_COLORS, btnGhost, btnPrimary, colorFor, setTagColors, inputCls, tint, type IconName } from './ui'
import { AutomationsView, FILTERS, HeadSlot, ProjectsView, FiltersView, TagsView, ListView, NameField, ProjectView, TodayView, UpcomingView, UpcomingWindows, type View } from './views'
import { SavedViewPage } from './saved'
import { viewColor } from './viewText'

export default function App({ userId, email }: { userId: string; email: string }) {
  const [state, dispatch] = useStore(userId)
  const { teams, dispatchTeam, api: teamApi } = useTeams(email)
  const [look, setLook] = useLook()
  const [view, setView] = useState<View>({ kind: 'home' })
  const [openId, setOpenId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [nav, setNav] = useState(false)
  const [mini, setMini] = useState(() => { try { return localStorage.getItem('prism:mini') === '1' } catch { return false } })
  const toggleMini = () => setMini(m => { try { localStorage.setItem('prism:mini', m ? '0' : '1') } catch { /* private mode */ } return !m })
  const [q, setQ] = useState('')
  const [dialog, setDialog] = useState<'project' | 'team' | 'tag' | 'settings' | null>(null)
  // team: the project belongs to that team (project dialog), or the team being edited (team dialog).
  const [draft, setDraft] = useState<{ id?: string; name: string; color: string; team?: string }>({ name: '', color: PROJECT_COLORS[0] })
  const open = useCallback((id: string) => setOpenId(id), [])

  // Your space = your own data + team tasks assigned to you (and their subtasks); edits are routed back to the team.
  const assigned = (tm: Team, t: Task): boolean => t.assignees.includes(email) || (!!t.parentId && tm.data.tasks.some(p => p.id === t.parentId && assigned(tm, p)))
  const teamOf = (taskOrProject: string) => teams.find(tm => tm.data.tasks.some(t => t.id === taskOrProject) || tm.data.projects.some(p => p.id === taskOrProject))
  const merged: State = {
    ...state, people: [],
    tasks: [...state.tasks, ...teams.flatMap(tm => tm.data.tasks.filter(t => assigned(tm, t)))],
    projects: [...state.projects, ...teams.flatMap(tm => tm.data.projects.map(p => ({ ...p, team: { id: tm.id, name: tm.name, color: tm.color } })))],
  }
  const route = (a: Action) => {
    const tm = a.type === 'update' || a.type === 'remove' ? teamOf(a.id) : a.type === 'add' ? teamOf(a.task.parentId ?? a.task.projectId) : undefined
    if (tm) dispatchTeam(tm.id, a)
    else dispatch(a)
  }
  const ctx: Ctx = { state: merged, dispatch: route, open }
  // Saved views also reach tasks delegated to others, in the team projects you take part in.
  const inProject = (x: Team, id: string) => { const p = x.data.projects.find(y => y.id === id); return !!p && projectMembers(p, x.members.map(m => m.email)).includes(email) }
  const wide: Ctx = {
    ...ctx, wide: true,
    state: {
      ...merged,
      people: [...new Map(teams.flatMap(x => x.data.people).map(p => [p.id, p])).values()],
      tasks: [...state.tasks, ...teams.flatMap(x => x.data.tasks.filter(t => assigned(x, t) || inProject(x, t.projectId)))],
    },
  }
  const teamCtx = (tm: Team): Ctx => ({ state: tm.data, dispatch: a => dispatchTeam(tm.id, a), open })
  const [head, setHead] = useState<HTMLElement | null>(null)
  const [bar, setBar] = useState<HTMLElement | null>(null)
  const go = (v: View) => { setView(v); setNav(false) }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'q' && !(e.target as HTMLElement).closest('input,textarea,select') && !openId) { e.preventDefault(); setAdding(true) }
      if (e.key === '/' && !(e.target as HTMLElement).closest('input,textarea,select')) { e.preventDefault(); document.getElementById('search')?.focus() }
      if (e.key === 'Escape') setAdding(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openId])

  const toast = state.toast ?? teams.find(x => x.data.toast)?.data.toast ?? null
  const dismissToast = useCallback(() => {
    dispatch({ type: 'dismissToast' })
    teams.forEach(x => x.data.toast && dispatchTeam(x.id, { type: 'dismissToast' }))
  }, [dispatch, dispatchTeam, teams])
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(dismissToast, 4500)
    return () => clearTimeout(id)
  }, [toast, dismissToast])

  const t = today()
  const openTasks = merged.tasks.filter(x => !isDone(x.status) && !x.parentId)
  const todayCount = openTasks.filter(x => (x.when && span(x.when)[0] <= t) || (x.deadline && x.deadline <= t)).length
  const taskTeam = openId ? teams.find(tm => tm.data.tasks.some(x => x.id === openId)) : undefined
  const task = (taskTeam?.data ?? state).tasks.find(x => x.id === openId)

  // Pages inside a team read and write that team's data; the rest reads your space.
  const tm = teams.find(x => x.id === (view.kind === 'team' ? view.id : view.team))
  const c = tm ? teamCtx(tm) : ctx
  const own: Ctx = tm ? c : { state: { ...state, people: [] }, dispatch, open } // no delegating in your own space
  // Personal pages mix every team's tags; on a name clash yours wins there, while team tasks keep their team's colour.
  setTagColors(
    tm ? { ...state.tagColors, ...tm.data.tagColors } : { ...Object.assign({}, ...teams.map(x => x.data.tagColors)), ...state.tagColors },
    Object.fromEntries(teams.flatMap(x => x.data.projects.map(p => [p.id, { ...state.tagColors, ...x.data.tagColors }]))),
  )
  const saveTag = (from: string, to: string, color?: string) => { own.dispatch({ type: 'renameTag', from, to, color }); if (to !== from) goIn({ kind: 'tag', tag: to }) }
  const goIn = (v: View) => go(tm ? { ...v, team: tm.id } : v)

  // Each space lists its own projects, in the order you arranged (sidebarOrder lives only in your data); new ones go last.
  const rank = (id: string) => { const i = state.sidebarOrder?.indexOf(id) ?? -1; return i < 0 ? 1e9 : i }
  const sidebar = [
    ...state.projects.filter(p => p.id !== 'inbox').map(p => ({ p, team: undefined as Team | undefined })),
    ...teams.flatMap(x => x.data.projects.filter(p => projectMembers(p, x.members.map(m => m.email)).includes(email)).map(p => ({ p, team: x as Team | undefined }))),
  ].sort((a, b) => rank(a.p.id) - rank(b.p.id))

  const navCls = (active: boolean) => `flex h-9 w-full shrink-0 items-center gap-2.5 rounded-[10px] px-2.5 text-sm transition-colors duration-150 ${active ? 'bg-white/[0.08] font-medium text-white shadow-[inset_0_0_0_1px_var(--color-line)]' : 'text-ink-2 hover:bg-white/[0.04] hover:text-white/90 active:bg-white/[0.08]'}`
  const row = (key: string, active: boolean, onClick: () => void, icon: IconName, label: string, count?: number) => (
    <button key={key} type="button" onClick={onClick} aria-current={active ? 'page' : undefined} className={navCls(active)}>
      <Icon name={icon} className={`size-[17px] shrink-0 ${active ? 'text-white' : 'text-ink-3'}`} />
      <span className="flex-1 truncate text-left">{label}</span>
      {!!count && <span className={`shrink-0 text-xs tabular-nums ${active ? 'text-white/70' : 'text-white/35'}`}>{count}</span>}
    </button>
  )
  const item = (v: View, icon: IconName, label: string, count?: number) => row(label, JSON.stringify(v) === JSON.stringify(view), () => go(v), icon, label, count)

  // The open team page, grouped under the sidebar entry it belongs to.
  const teamSection = view.kind === 'team' ? (view.tab === 'tasks' || view.tab === 'projects' || !view.tab ? 'overview' : view.tab)
    : view.kind === 'view' || view.kind === 'filter' ? 'filters' : view.kind === 'tag' ? 'tags' : null
  const teamItem = (id: string, tab: 'filters' | 'tags' | 'automations' | 'members' | undefined, icon: IconName, label: string) =>
    row(label, teamSection === (tab ?? 'overview'), () => go({ kind: 'team', id, tab }), icon, label)
  const inSpace = sidebar.filter(e => e.team?.id === tm?.id)

  const initials = (name: string) => name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
  const spaceCls = (active: boolean) => `press relative grid size-11 shrink-0 place-items-center rounded-xl border text-[13px] font-semibold transition-colors ${active ? 'border-white bg-white text-canvas' : 'border-line hover:bg-white/[0.06]'}`
  const spaces = () => <>
    <Tip label="Meu espaço"><button type="button" onClick={() => go({ kind: 'home' })} aria-label="Meu espaço" aria-pressed={!tm} className={spaceCls(!tm)}>Eu</button></Tip>
    {teams.map(x => {
      const n = x.data.tasks.filter(y => !y.parentId && !isDone(y.status) && y.assignees.includes(email)).length
      const active = tm?.id === x.id
      return (
        <Tip key={x.id} label={n ? `${x.name}: ${n} atribuídas a você` : x.name}>
          <button type="button" onClick={() => go({ kind: 'team', id: x.id })} aria-label={x.name} aria-pressed={active} className={spaceCls(active)} style={active ? undefined : { color: x.color }}>
            {initials(x.name)}
            {!!n && <span aria-hidden className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-raised px-1 text-[10px] text-ink-2 tabular-nums ring-1 ring-line">{n}</span>}
          </button>
        </Tip>
      )
    })}
    <Tip label="Novo time"><button type="button" onClick={newTeam} aria-label="Novo time" className={`${spaceCls(false)} text-ink-3`}><Icon name="plus" className="size-4" /></button></Tip>
  </>

  const sectionHead = (title: string, onTitle: () => void, addLabel: string, onAdd: () => void) => (
    <div className="mt-4 mb-1 flex shrink-0 items-center justify-between px-2.5">
      <button type="button" onClick={onTitle} className="rounded-md text-xs text-ink-3 transition-colors hover:text-white">{title}</button>
      <button type="button" aria-label={addLabel} onClick={onAdd} className="grid size-6 place-items-center rounded-md text-ink-3 transition-colors hover:bg-white/[0.07] hover:text-iris active:bg-white/[0.1]"><Icon name="plus" className="size-3.5" /></button>
    </div>
  )
  const viewList = (c.state.views ?? []).map(v => {
    const active = view.kind === 'view' && view.id === v.id
    const s = (tm ? c : wide).state
    const n = viewTasks(v, s.tasks).length
    return (
      <button key={v.id} type="button" onClick={() => goIn({ kind: 'view', id: v.id })} aria-current={active ? 'page' : undefined} className={navCls(active)}>
        <span className="shrink-0" style={{ color: viewColor(v, s) }}><Icon name={v.layout} className="size-[17px]" /></span>
        <span className="min-w-0 flex-1 truncate text-left">{v.name}</span>
        {!!n && <span className={`shrink-0 text-xs tabular-nums ${active ? 'text-white/70' : 'text-white/35'}`}>{n}</span>}
      </button>
    )
  })
  const viewsSection = <>
    {sectionHead('Visualizações', () => go(tm ? { kind: 'team', id: tm.id, tab: 'filters' } : { kind: 'filters' }), 'Nova visualização', () => goIn({ kind: 'view', id: 'new' }))}
    {viewList}
  </>
  const projectList = (
    <Sortable ids={inSpace.map(e => e.p.id)} onMove={(from, to) => {
      const ids = sidebar.map(e => e.p.id), i = ids.indexOf(from), j = ids.indexOf(to)
      ids.splice(j, 0, ...ids.splice(i, 1))
      dispatch({ type: 'sidebarOrder', ids })
    }}>
      {inSpace.map(({ p, team: x }) => {
        const active = view.kind === 'project' && view.id === p.id
        const n = (x?.data ?? state).tasks.filter(y => y.projectId === p.id && !y.parentId && !isDone(y.status)).length
        return (
          <SortableNav key={p.id} id={p.id} onClick={() => go({ kind: 'project', id: p.id, team: x?.id })} aria-current={active ? 'page' : undefined} className={navCls(active)}>
            <span style={{ color: p.color }} className="shrink-0"><Icon name={x ? 'teamProject' : 'hash'} className="size-[17px]" /></span>
            <span className="min-w-0 flex-1 truncate text-left">{p.name}</span>
            {!!n && <span className={`shrink-0 text-xs tabular-nums ${active ? 'text-white/70' : 'text-white/35'}`}>{n}</span>}
          </SortableNav>
        )
      })}
    </Sortable>
  )

  // Over photo backgrounds pages keep a glass card to stay legible; over the drawn ones they sit flat on the canvas.
  const card = 'data-photo' in bgProps(look.bg) ? 'float rounded-[28px] px-4 py-6 sm:px-8 sm:py-8' : 'px-1 sm:px-3'
  const tabs: [string, IconName, boolean, () => void][] = [
    ['Hoje', 'today', view.kind === 'today', () => go({ kind: 'today' })],
    ['Em breve', 'upcoming', view.kind === 'upcoming', () => go({ kind: 'upcoming' })],
    ['Projetos', 'hash', view.kind === 'projects' || view.kind === 'project', () => go(tm ? { kind: 'team', id: tm.id, tab: 'projects' } : { kind: 'projects' })],
    ['Menu', 'menu', nav, () => setNav(true)],
  ]
  const tabBtn = ([label, icon, active, onClick]: typeof tabs[number]) => (
    <button key={label} type="button" onClick={onClick} aria-current={active ? 'page' : undefined} className={`flex h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] ${active ? 'font-semibold text-iris' : 'text-ink-2'}`}>
      <Icon name={icon} className="size-5" />{label}
    </button>
  )

  const newProject = (team?: Team) => { setDraft({ name: '', color: PROJECT_COLORS[(team?.data ?? state).projects.length % PROJECT_COLORS.length], team: team?.id }); setDialog('project') }
  const addProject = () => {
    const name = draft.name.trim()
    if (!name) return
    const id = draft.id ?? uid()
    const prev = (teams.find(x => x.id === draft.team)?.data ?? state).projects.find(p => p.id === id)
    // New team projects start with just you; add people from the project page.
    const a: Action = { type: 'saveProject', project: { ...prev, id, name, color: draft.color, members: prev?.members ?? (draft.team ? [email] : undefined) } }
    if (draft.team) dispatchTeam(draft.team, a)
    else dispatch(a)
    setDialog(null)
    go({ kind: 'project', id, team: draft.team })
  }
  const newTag = () => { setDraft({ name: '', color: PROJECT_COLORS[0] }); setDialog('tag') }
  // New tag: renaming a name onto itself just records its colour.
  const submitTag = () => { const n = draft.name.trim(); if (!n) return; saveTag(draft.id ?? n, n, draft.color); setDialog(null) }
  const newTeam = () => { setDraft({ name: '', color: PROJECT_COLORS[teams.length % PROJECT_COLORS.length] }); setDialog('team') }
  const saveTeam = async () => {
    const name = draft.name.trim()
    if (!name) return
    setDialog(null)
    if (draft.team) return teamApi.rename(draft.team, name, draft.color)
    const id = await teamApi.create(name, draft.color)
    if (id) go({ kind: 'team', id, tab: 'members' })
  }

  const searchHits = (s: string) => {
    if (s.startsWith('+')) return c.state.tasks.filter(x => x.assignees.includes(s.slice(1)) && !isDone(x.status))
    const n = s.toLowerCase()
    return c.state.tasks.filter(x => (x.title + ' ' + x.description + ' ' + x.tags.join(' ')).toLowerCase().includes(n))
  }

  let content
  switch (view.kind) {
    case 'home': content = <HomeView ctx={ctx} go={go} />; break
    case 'today': content = <TodayView ctx={ctx} />; break
    case 'upcoming': content = <UpcomingView ctx={ctx} />; break
    case 'filters': content = <FiltersView ctx={ctx} wide={wide} go={go} />; break
    case 'tags': content = <TagsView ctx={ctx} go={go} onNew={newTag} teams={teams} />; break
    case 'projects': content = <ProjectsView ctx={own} go={go} onNew={() => newProject()} />; break
    case 'automations': content = <AutomationsView ctx={own} />; break
    case 'teams': content = <TeamsView teams={teams} me={email} go={go} onNew={newTeam} />; break
    case 'team': content = tm ? <TeamView key={tm.id} team={tm} ctx={c} me={email} tab={view.tab} go={goIn} api={teamApi} onNewProject={() => newProject(tm)} onNewTag={newTag}
      onEdit={() => { setDraft({ name: tm.name, color: tm.color, team: tm.id }); setDialog('team') }} onGone={() => go({ kind: 'teams' })} />
      : <p className="text-sm text-white/45">Carregando time…</p>; break
    case 'pomodoro': content = <PomodoroView ctx={ctx} />; break
    case 'library': content = <LibraryView state={state} dispatch={dispatch} />; break
    case 'notes': content = <NotesView ctx={ctx} focus={view.focus} key={view.focus} />; break
    case 'project': content = <ProjectView key={view.id} ctx={c} id={view.id} team={tm?.name}
      people={tm && c.state.projects.some(p => p.id === view.id) && <ProjectPeople team={tm} project={c.state.projects.find(p => p.id === view.id)!} ctx={c} me={email} />}
      onDeleted={() => go(tm ? { kind: 'team', id: tm.id, tab: 'projects' } : { kind: 'projects' })}
      onEdit={() => { const p = c.state.projects.find(x => x.id === view.id); if (p) { setDraft({ ...p, team: tm?.id }); setDialog('project') } }} />; break
    // Renaming or removing a tag touches your own data (or the team's, inside a team); delegated tasks keep their team tags.
    case 'tag': content = <ListView ctx={c} title={<NameField key={view.tag} label="Nome da etiqueta" value={view.tag} onSave={to => to !== view.tag && saveTag(view.tag, to)} />} icon="tag" color={colorFor(view.tag)} tasks={c.state.tasks.filter(x => x.tags.includes(view.tag) && !isDone(x.status))}
      onEdit={() => { setDraft({ id: view.tag, name: view.tag, color: colorFor(view.tag) }); setDialog('tag') }}
      onDelete={() => { if (confirm(`Remover a etiqueta “${view.tag}” de todas as tarefas?`)) { own.dispatch({ type: 'removeTag', tag: view.tag }); go(tm ? { kind: 'team', id: tm.id, tab: 'tags' } : { kind: 'tags' }) } }} />; break
    case 'filter': content = <ListView ctx={c} title={FILTERS[view.id].label} icon={FILTERS[view.id].icon} color={FILTERS[view.id].color} tasks={c.state.tasks.filter(x => FILTERS[view.id].test(x, c.state.tasks))} />; break
    case 'view': content = <SavedViewPage key={(view.team ?? '') + view.id} id={view.id} ctx={tm ? c : wide} team={tm?.name} back={tm ? { kind: 'team', id: tm.id, tab: 'filters' } : { kind: 'filters' }} go={goIn}
      ctxFor={pid => { const x = teams.find(y => y.data.projects.some(p => p.id === pid)); return x ? teamCtx(x) : ctx }} />; break
    case 'search': {
      const who = view.q.startsWith('+') ? c.state.people.find(p => p.id === view.q.slice(1)) : null
      content = who
        ? <ListView ctx={ctx} title={<span className="flex items-center gap-2.5"><Avatar person={who} size="size-8" bare />{who.name}</span>} team={tm?.name} tasks={searchHits(view.q)} />
        : <ListView ctx={ctx} title={`Busca: ${view.q}`} icon="search" color={PALETTE.iris} tasks={searchHits(view.q)} />
    }
  }

  return (
    <div className="flex min-h-dvh text-white">
      <div className="backdrop bd" {...bgProps(look.bg)} aria-hidden />
      {nav && <div className="fade fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setNav(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-40 flex h-dvh transition-transform motion-reduce:transition-none lg:sticky lg:top-0 lg:shrink-0 lg:translate-x-0 ${nav ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex w-[68px] flex-col items-center gap-2.5 overflow-y-auto border-r border-white/[0.06] bg-canvas py-4">
          <span className="mb-2"><Logo /></span>
          {spaces()}
          <div className="mt-auto pt-2">
            <Tip label="Configurações"><button type="button" onClick={() => { setDialog('settings'); setNav(false) }} aria-label="Configurações" className={`${spaceCls(false)} text-ink-3`}><Icon name="settings" className="size-[18px]" /></button></Tip>
          </div>
        </div>
        <div className={`sidebar flex w-[232px] flex-col border-r border-white/[0.06] bg-surface px-3 py-4 ${mini ? 'lg:hidden' : ''}`}>
          <div className="px-2.5 pb-3">
            <div className="truncate text-base font-semibold">{tm ? tm.name : 'Meu espaço'}</div>
            <div className="text-xs text-ink-3">{tm ? `${tm.members.length} pessoa${tm.members.length === 1 ? '' : 's'}` : 'Só você vê'}</div>
          </div>
          <nav className="-mx-1 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-1">
            {tm ? <>
              {teamItem(tm.id, undefined, 'users', 'Visão do time')}
              {teamItem(tm.id, 'tags', 'tag', 'Etiquetas')}
              {teamItem(tm.id, 'automations', 'bolt', 'Automações')}
              {teamItem(tm.id, 'members', 'users', 'Membros')}
              {viewsSection}
              {sectionHead('Projetos', () => go({ kind: 'team', id: tm.id, tab: 'projects' }), 'Novo projeto', () => newProject(tm))}
              {projectList}
            </> : <>
              {item({ kind: 'home' }, 'home', 'Início')}
              {item({ kind: 'project', id: 'inbox' }, 'inbox', 'Entrada', openTasks.filter(x => x.projectId === 'inbox').length)}
              {item({ kind: 'today' }, 'today', 'Hoje', todayCount)}
              {item({ kind: 'upcoming' }, 'upcoming', 'Em breve')}
              {viewsSection}
              {sectionHead('Projetos', () => go({ kind: 'projects' }), 'Novo projeto', () => newProject())}
              {projectList}
              <div className="mt-4 mb-1 shrink-0 px-2.5 text-xs text-ink-3">Ferramentas</div>
              {item({ kind: 'library' }, 'book', 'Biblioteca', state.books?.filter(b => b.shelf === 'reading').length)}
              {item({ kind: 'tags' }, 'tag', 'Etiquetas')}
              {item({ kind: 'notes' }, 'note', 'Anotações', state.notes.length)}
              {item({ kind: 'automations' }, 'bolt', 'Automações', state.automations.filter(a => a.enabled).length)}
              {item({ kind: 'pomodoro' }, 'timer', 'Pomodoro')}
            </>}
          </nav>
          <span className="px-2.5 pt-3 text-[11px] tabular-nums text-white/20">v{__APP_VERSION__}</span>
        </div>
      </aside>

      <main className="flex h-dvh min-w-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-white/[0.06] bg-surface px-3 py-2 lg:hidden">{spaces()}</div>
        {/* Page bar: same surface as the sidebar; pages portal their toolbar into it (see Header). */}
        <div className="pagebar z-20 flex h-[52px] shrink-0 items-center gap-2 border-b border-white/[0.06] bg-surface px-3">
          <button type="button" onClick={toggleMini} aria-label={mini ? 'Mostrar barra lateral' : 'Ocultar barra lateral'} aria-expanded={!mini}
            className="hidden size-8 shrink-0 place-items-center rounded-[10px] text-ink-3 transition-colors hover:bg-white/[0.07] hover:text-white lg:grid">
            <Icon name={mini ? 'panelOpen' : 'panel'} className="size-[18px]" />
          </button>
          <form role="search" className="min-w-0 flex-1" onSubmit={e => { e.preventDefault(); if (q.trim()) go({ kind: 'search', q: q.trim() }) }}>
            <label className="group flex h-8 w-full max-w-[340px] items-center gap-2.5 rounded-[10px] border border-white/[0.06] bg-canvas px-2.5 text-sm transition-[border-color,max-width,background-color] duration-300 ease-[cubic-bezier(.32,.72,0,1)] focus-within:max-w-[460px] focus-within:border-iris/40 focus-within:bg-raised motion-reduce:transition-none">
              <Icon name="search" className="size-4 shrink-0 text-ink-3 transition-colors group-focus-within:text-iris" />
              <input id="search" type="search" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Escape' && e.currentTarget.blur()} placeholder="Buscar tarefas" aria-label="Buscar tarefas" className="min-w-0 flex-1 bg-transparent text-white outline-none placeholder:text-white/35 [&::-webkit-search-cancel-button]:hidden" />
              <kbd className="rounded-[5px] border border-white/10 px-1.5 text-[10px] text-white/40 group-focus-within:hidden">/</kbd>
            </label>
          </form>
          <div ref={setBar} className="ml-auto flex min-w-0 shrink-0 items-center" />
          <button type="button" onClick={() => setAdding(true)} className="press hidden h-8 shrink-0 items-center gap-2 rounded-full bg-iris pr-2 pl-3.5 text-[13px] font-medium text-on hover:brightness-110 lg:flex">
            Adicionar tarefa<kbd className="rounded-full bg-black/15 px-1.5 font-sans text-[10px]">Q</kbd>
          </button>
        </div>
        {/* Left-anchored, not centred: the column hangs off the sidebar and leaves the backdrop open on the right. */}
        {/* Only this area scrolls vertically (page bar stays); the title scrolls with it, board columns scroll sideways on their own. */}
        <div className="min-h-0 w-full flex-1 overflow-y-auto has-[.board]:flex has-[.board]:flex-col has-[.table-view]:overflow-hidden px-3 py-5 sm:px-5 lg:py-9 lg:pl-8 lg:pr-9 has-[.board]:pb-0!">
          <div ref={setHead} />
          <HeadSlot.Provider value={head && bar && { head, bar }}>
          {view.kind === 'upcoming' ? (
            // Board mode: drop the Janelas card and the content card's surface, same as a project's board.
            <div className="flex flex-col gap-6 2xl:flex-row 2xl:items-start has-[.board]:flex-1 has-[.board]:flex-col! [&:has(.board)>:last-child]:hidden">
              <div className={`${card} rise min-w-0 max-w-[812px] 2xl:w-[760px] 2xl:shrink-0 has-[.board]:flex has-[.board]:flex-1 has-[.board]:flex-col has-[.board]:w-full! has-[.board]:max-w-none has-[.board]:shrink! has-[.board]:border-transparent! has-[.board]:bg-transparent! has-[.board]:shadow-none! has-[.board]:backdrop-blur-none! has-[.board]:px-0! has-[.board]:py-0!`}>{content}</div>
              <div className="float rise min-w-0 rounded-[28px] px-4 py-6 sm:px-6 2xl:sticky 2xl:top-4 2xl:ml-auto 2xl:w-[600px] 2xl:shrink"><UpcomingWindows ctx={ctx} /></div>
            </div>
          ) : <div className={`${view.kind === 'home' || view.kind === 'library' ? '' : card} rise ${view.kind === 'notes' || view.kind === 'library' ? '' : view.kind === 'home' ? '' : ['filters', 'tags', 'automations', 'team'].includes(view.kind) ? 'max-w-[960px]' : 'max-w-[1040px] has-[.board]:flex has-[.board]:flex-1 has-[.board]:flex-col has-[.table-view]:min-h-0 has-[.table-view]:min-w-0 has-[.board]:max-w-none has-[.board]:border-transparent! has-[.board]:bg-transparent! has-[.board]:shadow-none! has-[.board]:backdrop-blur-none! has-[.board]:px-0! has-[.board]:py-0!'}`}>{content}</div>}
          </HeadSlot.Provider>
        </div>
        <nav aria-label="Navegação principal" className="flex shrink-0 items-center border-t border-white/[0.06] bg-surface px-1 pb-[env(safe-area-inset-bottom)] lg:hidden">
          {tabs.slice(0, 2).map(tabBtn)}
          <button type="button" onClick={() => setAdding(true)} aria-label="Adicionar tarefa" className="press mx-2 grid size-12 shrink-0 place-items-center rounded-full bg-iris text-on"><Icon name="plus" className="size-6" /></button>
          {tabs.slice(2).map(tabBtn)}
        </nav>
      </main>

      {adding && (
        <QuickAddModal onClose={() => setAdding(false)}>
          <QuickAdd ctx={c} autoFocus projectId={view.kind === 'project' ? view.id : tm?.data.projects[0]?.id ?? 'inbox'} date={view.kind === 'today' ? t : undefined} onDone={() => setAdding(false)} />
        </QuickAddModal>
      )}
      {dialog === 'project' && (
        <Dialog title={draft.id ? 'Editar projeto' : 'Novo projeto'} onClose={() => setDialog(null)} footer={<>
          <button type="button" className={btnGhost} onClick={() => setDialog(null)}>Cancelar</button>
          <button type="button" className={btnPrimary} disabled={!draft.name.trim()} onClick={addProject}>{draft.id ? 'Salvar' : 'Criar projeto'}</button>
        </>}>
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl" style={{ background: tint(draft.color, 16), color: draft.color }}><Icon name={draft.team ? 'teamProject' : 'hash'} className="size-5" /></span>
            <input autoFocus className={inputCls} placeholder="Nome do projeto" aria-label="Nome do projeto" value={draft.name}
              onChange={e => setDraft({ ...draft, name: e.target.value })} onKeyDown={e => e.key === 'Enter' && addProject()} />
          </div>
          <ColorField value={draft.color} onChange={color => setDraft({ ...draft, color })} />
        </Dialog>
      )}
      {dialog === 'tag' && (
        <Dialog title={draft.id ? 'Editar etiqueta' : 'Nova etiqueta'} onClose={() => setDialog(null)} footer={<>
          <button type="button" className={btnGhost} onClick={() => setDialog(null)}>Cancelar</button>
          <button type="button" className={btnPrimary} disabled={!draft.name.trim()} onClick={submitTag}>{draft.id ? 'Salvar' : 'Criar etiqueta'}</button>
        </>}>
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl" style={{ background: tint(draft.color, 16), color: draft.color }}><Icon name="tag" className="size-5" /></span>
            <input autoFocus className={inputCls} placeholder="Nome da etiqueta" aria-label="Nome da etiqueta" value={draft.name}
              onChange={e => setDraft({ ...draft, name: e.target.value })} onKeyDown={e => e.key === 'Enter' && submitTag()} />
          </div>
          <ColorField value={draft.color} onChange={color => setDraft({ ...draft, color })} />
        </Dialog>
      )}
      {dialog === 'team' && (
        <Dialog title={draft.team ? 'Editar time' : 'Novo time'} onClose={() => setDialog(null)} footer={<>
          <button type="button" className={btnGhost} onClick={() => setDialog(null)}>Cancelar</button>
          <button type="button" className={btnPrimary} disabled={!draft.name.trim()} onClick={saveTeam}>{draft.team ? 'Salvar' : 'Criar time'}</button>
        </>}>
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl" style={{ background: tint(draft.color, 16), color: draft.color }}><Icon name="users" className="size-5" /></span>
            <input autoFocus className={inputCls} placeholder="Nome do time" aria-label="Nome do time" value={draft.name}
              onChange={e => setDraft({ ...draft, name: e.target.value })} onKeyDown={e => e.key === 'Enter' && saveTeam()} />
          </div>
          <ColorField value={draft.color} onChange={color => setDraft({ ...draft, color })} />
          {!draft.team && <p className="text-xs leading-relaxed text-white/45">Você entra como dono e convida as pessoas pelo e-mail. Só dentro do time dá para atribuir tarefas a outras pessoas.</p>}
        </Dialog>
      )}
      {dialog === 'settings' && <SettingsDialog email={email} look={look} onChange={setLook} onClose={() => setDialog(null)} />}
      {task && <TaskDetail key={task.id} task={task} ctx={taskTeam ? teamCtx(taskTeam) : ctx} team={taskTeam} onClose={() => setOpenId(null)} />}
      {toast && (
        <div role="status" key={toast.id} className="rise fixed bottom-24 left-1/2 lg:bottom-5 z-[60] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-full border border-white/[0.1] bg-raised py-2 pr-2 pl-4 text-sm shadow-[0_20px_45px_-20px_rgba(0,0,0,0.85)]">
          <Icon name="bolt" className="size-4 shrink-0 text-saffron" />
          <span className="truncate">{toast.text}</span>
          <button type="button" aria-label="Fechar aviso" onClick={dismissToast} className="grid size-7 place-items-center rounded-full text-ink-2 hover:text-white"><Icon name="x" className="size-3.5" /></button>
        </div>
      )}
    </div>
  )
}

function SortableNav({ id, className, ...rest }: { id: string } & ComponentProps<'button'>) {
  const { ref, style, handle, dragging } = useRow(id)
  return <button ref={ref} style={style} {...handle} type="button" {...rest} className={`${className} ${dragging ? 'bg-raised shadow-[0_12px_30px_-12px_rgba(0,0,0,.9)]' : ''}`} />
}
