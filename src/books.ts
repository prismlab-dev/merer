// Biblioteca: book model, pure helpers and the Open Library search.
import { diffDays, addDays, today, uid } from './lib.ts'

export type Shelf = 'want' | 'reading' | 'done' | 'dropped'
export type Measure = 'pages' | 'chapters' | 'volumes' | 'percent'
export interface BookNote { id: string; text: string; where: string } // where: "página 14"
/** One volume of a multi-tome book. Without a chapter count it is read or not read, as a single unit. */
export interface Tome { id: string; name: string; chapters: number | null; read: number[]; group?: string }
export interface Book {
  id: string
  title: string
  author: string
  cover: string | null
  shelf: Shelf
  measure: Measure
  total: number | null // unused when measure is percent
  current: number
  rating: number // 0 = none, else 1–5
  notes: BookNote[]
  startedAt: string | null
  finished: string[] // one date per completed reading; rereads keep the old ones
  updatedAt: string
  tomes?: Tome[] // only meaningful when measure is volumes; total and current mirror it
  preset?: 'bible'
}

export const newBook = (p: Partial<Book> & { title: string }): Book => ({
  id: uid(), author: '', cover: null, shelf: 'want', measure: 'pages', total: null, current: 0, rating: 0,
  notes: [], startedAt: null, finished: [], updatedAt: today(), ...p,
})

const seq = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
export const tomeSize = (t: Tome) => t.chapters ?? 1
export const tomeFull = (t: Tome) => t.read.length >= tomeSize(t)
export const tomeStats = (tomes: Tome[]) => ({
  chapters: tomes.reduce((n, t) => n + tomeSize(t), 0),
  read: tomes.reduce((n, t) => n + t.read.length, 0),
  full: tomes.filter(tomeFull).length,
})
export const markAll = (t: Tome, on: boolean): Tome => ({ ...t, read: on ? seq(tomeSize(t)) : [] })
export const toggleChapter = (t: Tome, c: number): Tome =>
  ({ ...t, read: t.read.includes(c) ? t.read.filter(x => x !== c) : [...t.read, c].sort((a, b) => a - b) })
/** A finished tome stays finished when its chapter count changes; a partial one keeps the chapters that still exist. */
export const resizeTome = (t: Tome, chapters: number | null): Tome => {
  const next = { ...t, chapters }
  return t.read.length && tomeFull(t) ? markAll(next, true) : { ...next, read: t.read.filter(c => c <= tomeSize(next)) }
}
export const newTome = (name: string, chapters: number | null = null): Tome => ({ id: uid(), name, chapters, read: [] })
/** Typed or pasted lines, one tome each; "Name; 22" (or tab, or comma) also sets the chapter count. */
export const parseTomes = (text: string): Tome[] => text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
  const m = l.match(/^(.*?)\s*[;,\t]\s*(\d{1,4})$/)
  return m?.[1] ? newTome(m[1], Number(m[2]) || null) : newTome(l)
})

const listed = (b: Book) => (b.measure === 'volumes' && b.tomes?.length ? b.tomes : null)

export function withTomes(b: Book, tomes: Tome[], day = today()): Book {
  return { ...b, tomes, total: tomes.length || null, current: tomeStats(tomes).full, updatedAt: day }
}

export const percent = (b: Book) => {
  const tomes = listed(b)
  if (tomes) {
    const { read, chapters } = tomeStats(tomes)
    // Floor, so 100% only ever means everything is read.
    return Math.floor((read / chapters) * 100)
  }
  return Math.min(100, b.measure === 'percent' ? b.current : b.total ? Math.round((b.current / b.total) * 100) : 0)
}

export function moveShelf(b: Book, shelf: Shelf, day = today()): Book {
  if (shelf === b.shelf) return b
  const next = { ...b, shelf, updatedAt: day }
  if (shelf === 'done') {
    next.current = b.measure === 'percent' ? 100 : b.total ?? b.current
    if (b.tomes) next.tomes = b.tomes.map(t => markAll(t, true))
    if (!b.finished.includes(day)) next.finished = [...b.finished, day].sort()
  }
  if (shelf === 'reading') {
    // Reading a finished book again starts over; anything else resumes where it stopped.
    if (b.shelf === 'done') { next.current = 0; next.startedAt = day; if (b.tomes) next.tomes = b.tomes.map(t => markAll(t, false)) }
    else next.startedAt = b.startedAt ?? day
  }
  return next
}

/** Switch how progress is counted; going to or from percent keeps the same position. */
export function setMeasure(b: Book, measure: Measure): Book {
  if (measure === b.measure) return b
  const tomes = b.tomes?.length ? b.tomes : null
  if (tomes && measure === 'volumes') return withTomes({ ...b, measure }, tomes)
  // Leaving a tome list: its count of tomes means nothing as pages or chapters.
  if (tomes && b.measure === 'volumes' && measure !== 'percent') return { ...b, measure, total: null, current: 0 }
  const current = measure === 'percent' ? percent(b)
    : b.measure === 'percent' ? Math.round(((b.total ?? 0) * b.current) / 100) : b.current
  return { ...b, measure, current }
}

const UNIT: Record<Exclude<Measure, 'percent'>, [string, string]> = {
  pages: ['página', 'páginas'], chapters: ['capítulo', 'capítulos'], volumes: ['tomo', 'tomos'],
}
export function progressText(b: Book) {
  if (b.measure === 'percent') return 'lido'
  const [one, many] = UNIT[b.measure]
  return b.measure === 'volumes'
    ? `${b.current}${b.total ? ` de ${b.total}` : ''} ${b.current === 1 && !b.total ? one : many}`
    : `${one} ${b.current}${b.total ? ` de ${b.total}` : ''}`
}

/** Pace since the start date, and the day the book ends at that pace. */
export function estimate(b: Book, day = today()) {
  if (b.shelf !== 'reading' || b.measure === 'percent' || !b.startedAt) return null
  const tomes = listed(b)
  const stats = tomes && tomeStats(tomes)
  const current = stats ? stats.read : b.current, total = stats ? stats.chapters : b.total
  if (!total || !current || current >= total) return null
  const days = diffDays(b.startedAt, day) + 1
  if (days < 2) return null
  const perDay = current / days
  return { perDay: Math.max(1, Math.round(perDay)), unit: UNIT[tomes ? 'chapters' : b.measure][1], end: addDays(day, Math.ceil((total - current) / perDay)) }
}

/** Every completed reading in a year, newest first. */
export const finishedIn = (books: Book[], year: string) =>
  books.flatMap(book => book.finished.filter(d => d.startsWith(year)).map(date => ({ book, date })))
    .sort((a, b) => b.date.localeCompare(a.date))

export interface Hit { key: string; title: string; author: string; cover: string | null; pages: number | null }
interface Doc { key: string; title: string; author_name?: string[]; cover_i?: number; number_of_pages_median?: number; editions?: { docs: { title?: string; cover_i?: number }[] } }

export interface Edition { table_of_contents?: { title?: string }[]; languages?: { key: string }[] }
const EXTRAS = /^\W*(capa|cover|sum[aá]rio|contents|pref[aá]cio|preface|foreword|introdu|introduction|agradecimentos|acknowledg|notas|notes|[ií]ndice|index|bibliogra|title page|copyright|dedicat)/i

/** The catalogue has no chapter count, only some editions' tables of contents: the most common length wins, Portuguese breaking ties. */
export function guessChapters(editions: Edition[]): number | null {
  const por = (e: Edition) => Number(!!e.languages?.some(l => l.key === '/languages/por'))
  const sizes = [...editions].sort((a, b) => por(b) - por(a))
    .map(e => e.table_of_contents?.filter(c => !EXTRAS.test(c.title ?? '')).length ?? 0)
    .filter(n => n > 2)
  const times = (n: number) => sizes.filter(x => x === n).length
  return sizes.reduce<number | null>((best, n) => (best === null || times(n) > times(best) ? n : best), null)
}

export async function fetchChapters(work: string, signal: AbortSignal) {
  const res = await fetch(`https://openlibrary.org${work}/editions.json?limit=200`, { signal })
  if (!res.ok) throw new Error(`Open Library ${res.status}`)
  return guessChapters((await res.json() as { entries: Edition[] }).entries)
}

/** Free public catalogue; only the typed query leaves the app. */
export async function searchBooks(q: string, signal: AbortSignal): Promise<Hit[]> {
  const params = new URLSearchParams({ q, lang: 'pt', limit: '6', fields: 'key,title,author_name,cover_i,number_of_pages_median,editions,editions.title,editions.cover_i' })
  const res = await fetch(`https://openlibrary.org/search.json?${params}`, { signal })
  if (!res.ok) throw new Error(`Open Library ${res.status}`)
  const { docs } = await res.json() as { docs: Doc[] }
  return docs.map(d => {
    const edition = d.editions?.docs[0] // the Portuguese edition when there is one
    const cover = edition?.cover_i ?? d.cover_i
    return {
      key: d.key, title: edition?.title ?? d.title, author: d.author_name?.[0] ?? '',
      cover: cover ? `https://covers.openlibrary.org/b/id/${cover}-M.jpg` : null, pages: d.number_of_pages_median ?? null,
    }
  })
}
