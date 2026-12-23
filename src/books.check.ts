// Run: npx tsx src/books.check.ts
import assert from 'node:assert/strict'
import { estimate, finishedIn, moveShelf, newBook, percent, setMeasure } from './books.ts'

let b = newBook({ title: 'Duna', total: 680 })
b = moveShelf(b, 'reading', '2026-01-01')
assert.equal(b.startedAt, '2026-01-01')
b = { ...b, current: 340 }
assert.equal(percent(b), 50)
assert.deepEqual(estimate(b, '2026-01-10'), { perDay: 34, unit: 'páginas', end: '2026-01-20' })

assert.equal(setMeasure(b, 'percent').current, 50)
assert.equal(setMeasure(setMeasure(b, 'percent'), 'pages').current, 340)

b = moveShelf(b, 'done', '2026-02-01')
assert.deepEqual([b.current, b.finished], [680, ['2026-02-01']])
b = moveShelf(b, 'reading', '2027-03-01') // reread: starts over, history stays
assert.deepEqual([b.current, b.startedAt, b.finished], [0, '2027-03-01', ['2026-02-01']])
b = moveShelf(b, 'done', '2027-04-01')
assert.equal(finishedIn([b], '2026').length, 1)
assert.equal(finishedIn([b], '2027')[0].date, '2027-04-01')

// Stopping and resuming keeps the place.
const d = moveShelf(moveShelf({ ...newBook({ title: 'x', total: 100 }), shelf: 'reading', current: 30, startedAt: '2026-01-01' }, 'dropped'), 'reading')
assert.deepEqual([d.current, d.startedAt], [30, '2026-01-01'])
console.log('books ok')

{
  const { guessChapters } = await import('./books.ts')
  const toc = (n: number, por = false) => ({ table_of_contents: Array.from({ length: n }, () => ({ title: 'x' })), languages: por ? [{ key: '/languages/por' }] : [] })
  assert.equal(guessChapters([toc(3), toc(19), toc(19), toc(21)]), 19)
  assert.equal(guessChapters([toc(29), toc(20, true)]), 20)
  assert.equal(guessChapters([toc(2), {}]), null)
  assert.equal(guessChapters([{ table_of_contents: [{ title: 'Preface' }, ...toc(17).table_of_contents] }]), 17)
  console.log('chapters ok')
}

// Tome lists: the percentage counts chapters, finishing marks everything, rereading clears it.
{
  const { bibleBook } = await import('./bible.ts')
  const { markAll, parseTomes, resizeTome, toggleChapter, tomeStats, withTomes } = await import('./books.ts')
  const bible = bibleBook()
  assert.deepEqual([bible.tomes!.length, tomeStats(bible.tomes!).chapters], [66, 1189])
  assert.deepEqual(['Antigo', 'Novo'].map(g => tomeStats(bible.tomes!.filter(t => t.group === g)).chapters), [929, 260])
  const one = withTomes(bible, bible.tomes!.map((t, i) => (i ? t : markAll(t, true))))
  assert.deepEqual([one.current, one.total, percent(one)], [1, 66, 4])
  const done = moveShelf({ ...one, shelf: 'reading' }, 'done', '2026-05-01')
  assert.deepEqual([done.current, percent(done)], [66, 100])
  assert.equal(percent(moveShelf(done, 'reading', '2027-01-01')), 0)
  assert.equal(setMeasure(one, 'pages').total, null)
  assert.equal(setMeasure(setMeasure(one, 'pages'), 'volumes').current, 1)
  const t = parseTomes('1 Samuel\n\nApêndices; 3\nA, B, 12')
  assert.deepEqual(t.map(x => [x.name, x.chapters]), [['1 Samuel', null], ['Apêndices', 3], ['A, B', 12]])
  assert.deepEqual(resizeTome(markAll(t[1], true), 5).read, [1, 2, 3, 4, 5])
  assert.deepEqual(resizeTome(toggleChapter(toggleChapter(t[1], 3), 1), 2).read, [1])
  console.log('tomes ok')
}
