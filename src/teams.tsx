import { useState, type FormEvent } from 'react'
import { type Project, isDone, projectMembers, span, today } from './lib'
import type { Team, TeamApi } from './store'
import type { Ctx } from './tasks'
import { Avatar, Icon, btnPrimary, btnTool, inputCls } from './ui'
import { AutomationsView, FiltersView, TagsView, HeadSlot, Header, MenuItem, MenuLabel, MenuSep, ToolMenu, ProjectsView, type TeamTab, type View } from './views'

const TABS: [TeamTab, string][] = [['tasks', 'Visão geral'], ['projects', 'Projetos'], ['filters', 'Visualizações'], ['tags', 'Etiquetas'], ['automations', 'Automações'], ['members', 'Membros']]

export function TeamView({ team, ctx, me, tab = 'tasks', go, api, onEdit, onNewProject, onNewTag, onGone }: {
  team: Team; ctx: Ctx; me: string; tab?: TeamTab; go: (v: View) => void; api: TeamApi
  onEdit: () => void; onNewProject: () => void; onNewTag: () => void; onGone: () => void
}) {
  const owner = team.members.some(m => m.email === me && m.role === 'owner')
  const roots = ctx.state.tasks.filter(t => !t.parentId && !isDone(t.status))
  const leave = async () => {
    if (owner ? !confirm(`Excluir o time “${team.name}” com todos os projetos e tarefas, para todos os membros?`) : !confirm(`Sair do time “${team.name}”?`)) return
    await (owner ? api.remove(team.id) : api.removeMember(team.id, me))
    onGone()
  }
  return (
    <>
      <Header title={team.name} sub={
        <span className="flex items-center gap-2">
          <span className="flex -space-x-1.5">{ctx.state.people.slice(0, 5).map(p => <Avatar key={p.id} person={p} />)}</span>
          {team.members.length} membro{team.members.length === 1 ? '' : 's'}
          <span aria-hidden className="text-white/25">·</span>
          {roots.length} tarefa{roots.length === 1 ? '' : 's'} abertas
        </span>
      }>
        <ToolMenu icon="more" label="Mais ações">
          {owner && <MenuItem icon={<Icon name="edit" className="size-4 text-ink-3" />} onClick={onEdit}>Editar time</MenuItem>}
          <MenuItem danger icon={<Icon name={owner ? 'trash' : 'x'} className="size-4 text-ink-3" />} onClick={leave}>{owner ? 'Excluir time' : 'Sair do time'}</MenuItem>
        </ToolMenu>
      </Header>

      <div role="tablist" aria-label="Seções do time" className="mb-6 flex gap-1 overflow-x-auto">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => go({ kind: 'team', id: team.id, tab: id })}
            className={`shrink-0 rounded-full px-3 py-1.5 text-[13px] transition-colors ${tab === id ? 'bg-white/[0.1] text-white' : 'text-ink-2 hover:text-white'}`}>
            {label}
          </button>
        ))}
      </div>

      <HeadSlot.Provider value={false}>
        {/* flex column so each tab's toolbar (order-last) sits under its list */}
        <div className="flex flex-col">
        {tab === 'tasks' && <Overview ctx={ctx} team={team} go={go} onNewProject={onNewProject} />}
        {tab === 'projects' && <ProjectsView ctx={ctx} go={go} onNew={onNewProject} />}
        {tab === 'filters' && <FiltersView ctx={ctx} go={go} />}
        {tab === 'tags' && <TagsView ctx={ctx} go={go} onNew={onNewTag} />}
        {tab === 'automations' && <AutomationsView ctx={ctx} />}
        {tab === 'members' && <Members team={team} ctx={ctx} me={me} owner={owner} api={api} />}
        </div>
      </HeadSlot.Provider>
    </>
  )
}

/** Every team you belong to, like the projects page. */
export function TeamsView({ teams, me, go, onNew }: { teams: Team[]; me: string; go: (v: View) => void; onNew: () => void }) {
  return (
    <>
      <Header title="Meus times" sub={`${teams.length} time${teams.length === 1 ? '' : 's'}`}>
        <button type="button" className={btnPrimary} onClick={onNew}><Icon name="plus" className="size-3.5" />Novo time</button>
      </Header>
      {teams.length === 0 && <p className="py-10 text-sm text-white/45">Você ainda não está em nenhum time. Crie um para dividir projetos e delegar tarefas.</p>}
      {teams.map(t => {
        const mine = t.data.tasks.filter(x => !x.parentId && !isDone(x.status) && x.assignees.includes(me)).length
        const owner = t.members.some(m => m.email === me && m.role === 'owner')
        return (
          <button key={t.id} type="button" onClick={() => go({ kind: 'team', id: t.id })}
            className="flex w-full items-center gap-3 border-b border-white/[0.06] py-3 text-left text-sm hover:bg-white/[0.015]">
            <span style={{ color: t.color }}><Icon name="users" /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-white/85">{t.name}</span>
              <span className="text-xs text-white/40">{owner ? 'Dono' : 'Membro'}, {t.data.projects.length} projeto{t.data.projects.length === 1 ? '' : 's'}</span>
            </span>
            <span className="hidden -space-x-1.5 sm:flex">{t.data.people.slice(0, 5).map(p => <Avatar key={p.id} person={p} />)}</span>
            <span className="w-28 text-right text-xs text-white/35 tabular-nums">{mine ? `${mine} para você` : 'Nada para você'}</span>
          </button>
        )
      })}
    </>
  )
}

/**
 * Who is in a team project. Only the team owner edits it; everyone else sees the faces.
 * ponytail: organises the sidebar, not access control; every member can still read the whole team blob.
 */
export function ProjectPeople({ team, project, ctx, me }: { team: Team; project: Project; ctx: Ctx; me: string }) {
  const members = projectMembers(project, team.members.map(m => m.email))
  const owner = team.members.some(m => m.email === me && m.role === 'owner')
  const faces = ctx.state.people.filter(p => members.includes(p.id))
  // Rendered inside the project's "more" menu: the owner toggles members, everyone else just sees who's in.
  return (
    <>
      <MenuSep /><MenuLabel>Pessoas no projeto</MenuLabel>
      {(owner ? ctx.state.people : faces).map(p => (
        <MenuItem key={p.id} icon={<Avatar person={p} size="size-5" bare />} checked={owner ? members.includes(p.id) : undefined}
          onClick={() => owner && ctx.dispatch({ type: 'saveProject', project: { ...project, members: members.includes(p.id) ? members.filter(x => x !== p.id) : [...members, p.id] } })}>{p.name}</MenuItem>
      ))}
    </>
  )
}

/** Who holds what (one bar per person, split by project) and the projects. */
function Overview({ ctx, team, go, onNewProject }: { ctx: Ctx; team: Team; go: (v: View) => void; onNewProject: () => void }) {
  const t = today()
  const all = ctx.state.tasks.filter(x => !x.parentId)
  const open = all.filter(x => !isDone(x.status))
  const rows = ctx.state.people.map(p => {
    const mine = open.filter(x => x.assignees.includes(p.id))
    return { p, mine, late: mine.filter(x => (x.when && span(x.when)[1] < t) || (x.deadline && x.deadline < t)).length }
  })
  const most = Math.max(1, ...rows.map(r => r.mine.length))
  const head = 'mb-1 border-b border-white/[0.08] pb-2 text-[13px] font-semibold'
  return (
    <>
      <section className="mb-9">
        <h2 className={head}>Quem está com o quê</h2>
        {rows.map(({ p, mine, late }) => (
          <button key={p.id} type="button" onClick={() => go({ kind: 'search', q: '+' + p.id })}
            className="flex w-full flex-wrap items-center gap-x-3.5 gap-y-2 border-b border-white/[0.06] px-1 py-3 text-left hover:bg-white/[0.02]">
            <Avatar person={p} size="size-8" bare />
            <span className="w-32 min-w-0">
              <span className="block truncate text-sm font-medium">{p.name}</span>
              <span className="block text-xs text-ink-3">{team.members.find(m => m.email === p.id)?.role === 'owner' ? 'Dono' : 'Membro'}</span>
            </span>
            <span aria-hidden className="order-last flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-white/[0.06] sm:order-none sm:w-auto sm:flex-1">
              {ctx.state.projects.map(pr => {
                const n = mine.filter(x => x.projectId === pr.id).length
                return !!n && <span key={pr.id} title={`${pr.name}: ${n}`} style={{ width: `${(n / most) * 100}%`, background: pr.color }} />
              })}
            </span>
            <span className="ml-auto w-36 text-right text-xs text-ink-2 tabular-nums">
              {mine.length ? `${mine.length} aberta${mine.length === 1 ? '' : 's'}` : 'sem tarefas'}{!!late && <span className="text-coral">, {late} atrasada{late === 1 ? '' : 's'}</span>}
            </span>
          </button>
        ))}
        {ctx.state.projects.length > 1 && <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs text-ink-2">
          {ctx.state.projects.map(pr => <span key={pr.id} className="inline-flex items-center gap-1.5"><span className="size-2 rounded-[2px]" style={{ background: pr.color }} />{pr.name}</span>)}
        </p>}
      </section>

      <section className="mb-9">
        <h2 className={head}>Projetos</h2>
        <div className="grid gap-3 pt-3 sm:grid-cols-2 lg:grid-cols-3">
          {ctx.state.projects.map(p => {
            const mine = all.filter(x => x.projectId === p.id), done = mine.filter(x => isDone(x.status)).length
            return (
              <button key={p.id} type="button" onClick={() => go({ kind: 'project', id: p.id })} className="rounded-[14px] border border-white/[0.08] p-4 text-left transition-colors hover:border-white/20">
                <span className="flex items-center gap-2 text-sm font-medium"><span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: p.color }} /><span className="truncate">{p.name}</span></span>
                <span className="mt-1.5 block text-xs text-ink-3 tabular-nums">{mine.length - done} abertas · {done} concluídas</span>
              </button>
            )
          })}
          <button type="button" onClick={onNewProject} className="rounded-[14px] border border-dashed border-white/[0.15] p-4 text-sm text-ink-3 hover:border-white/30 hover:text-white">Novo projeto</button>
        </div>
      </section>
    </>
  )
}

function Members({ team, ctx, me, owner, api }: { team: Team; ctx: Ctx; me: string; owner: boolean; api: TeamApi }) {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const taken = team.members.some(m => m.email === email.trim().toLowerCase())
  const invite = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    await api.invite(team.id, email)
    setBusy(false)
    setEmail('')
  }
  return (
    <div className="max-w-xl">
      {owner && (
        <form onSubmit={invite} className="mb-6">
          <div className="flex gap-2">
            <input type="email" required className={inputCls} placeholder="email@exemplo.com" aria-label="E-mail do novo membro" value={email} onChange={e => setEmail(e.target.value)} />
            <button type="submit" className={`${btnPrimary} shrink-0`} disabled={busy || taken}>Convidar</button>
          </div>
          <p className="mt-2 text-xs text-white/40">{taken ? 'Essa pessoa já está no time.' : 'A pessoa vê o time ao entrar no Merer com esse e-mail.'}</p>
        </form>
      )}
      {team.members.map(m => {
        const person = ctx.state.people.find(p => p.id === m.email) ?? { id: m.email, name: m.email }
        return (
          <div key={m.email} className="flex items-center gap-3 border-b border-white/[0.06] py-2.5 text-sm">
            <Avatar person={person} size="size-7" bare />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-white/85">{person.name}{m.email === me && <span className="text-white/40"> (você)</span>}</span>
              <span className="block truncate text-xs text-white/40">{m.email} · {m.role === 'owner' ? 'Dono' : 'Membro'}</span>
            </span>
            {owner && m.email !== me && (
              <button type="button" onClick={() => confirm(`Remover ${m.email} do time?`) && api.removeMember(team.id, m.email)} className={`${btnTool} hover:text-coral`}>Remover</button>
            )}
          </div>
        )
      })}
    </div>
  )
}
