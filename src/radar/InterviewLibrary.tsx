import { useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import DOMPurify from 'dompurify'
import { Marked } from 'marked'

const renderer = new Marked().use({ gfm: true, renderer: { html: () => '' } })

const storageKey = 'verra-radar-interviews-v1'
type Entry = { id: string; title: string; markdown: string }

function readEntries(): Entry[] {
  const data: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
  if (!Array.isArray(data) || !data.every(entry => entry && typeof entry.id === 'string'
    && typeof entry.title === 'string' && typeof entry.markdown === 'string')) {
    throw new Error('本機題庫格式無法讀取。')
  }
  return data
}

export default function InterviewLibrary() {
  const [initial] = useState(() => {
    try {
      return { entries: readEntries(), error: '' }
    } catch {
      return { entries: [], error: '無法讀取瀏覽器裡的題庫。請確認本機儲存可用。' }
    }
  })
  const [entries, setEntries] = useState(initial.entries)
  const [draft, setDraft] = useState('')
  const [opened, setOpened] = useState<string>()
  const [error, setError] = useState(initial.error)
  const [busy, setBusy] = useState(false)

  function save(raw: string, filename?: string) {
    const markdown = raw.trim()
    if (!markdown) throw new Error('請輸入 Markdown 內容。')
    const title = /^#\s+(.+)$/m.exec(markdown)?.[1]?.trim()
      || filename?.replace(/\.md$/i, '') || markdown.split('\n', 1)[0] || 'AI 面試題'
    const entry = { id: crypto.randomUUID(), title: title.slice(0, 120), markdown }
    const updated = [entry, ...readEntries()]
    try {
      localStorage.setItem(storageKey, JSON.stringify(updated))
    } catch {
      throw new Error('儲存失敗。請確認瀏覽器允許本機儲存，或縮小文件後再試。')
    }
    setEntries(updated)
    setOpened(entry.id)
    setError('')
  }

  function onPasteSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      save(draft)
      setDraft('')
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : '儲存失敗。')
    }
  }

  async function onUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    if (!/\.md$/i.test(file.name)) {
      setError('請選擇一份 .md 文件。')
      return
    }
    setBusy(true)
    try {
      let markdown: string
      try {
        markdown = await file.text()
      } catch {
        throw new Error('無法讀取文件，請重新選擇。')
      }
      save(markdown, file.name)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : '匯入失敗。')
    } finally {
      setBusy(false)
    }
  }

  return <>
    <section className="hero" aria-labelledby="hero-title">
      <h1 id="hero-title">AI 面試題</h1>
      <p>貼上或匯入一份 Markdown，每份文件儲存在目前的瀏覽器。</p>
    </section>
    <form className="card interview-form" onSubmit={onPasteSubmit}>
      <label htmlFor="interview-markdown">Markdown 內容</label>
      <textarea id="interview-markdown" rows={7} value={draft} onChange={event => setDraft(event.target.value)} />
      <div className="actions">
        <button type="submit" className="import" disabled={busy}>儲存條目</button>
        <label className="import">上傳 .md<input type="file" accept=".md,text/markdown" onChange={onUpload} disabled={busy} /></label>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
    <section aria-label="已儲存的面試題">
      <h2>已儲存的面試題</h2>
      {entries.length === 0 && <p>尚無條目。</p>}
      {entries.map(entry => <article className="card interview-entry" key={entry.id}>
        <h3><button type="button" aria-expanded={opened === entry.id}
          onClick={() => setOpened(opened === entry.id ? undefined : entry.id)}>{entry.title}</button></h3>
        {opened === entry.id && <div className="interview-markdown" dangerouslySetInnerHTML={{
          __html: DOMPurify.sanitize(renderer.parse(entry.markdown, { async: false }), {
            USE_PROFILES: { html: true }, FORBID_TAGS: ['img', 'input'], ALLOW_DATA_ATTR: false,
          }),
        }} />}
      </article>)}
    </section>
  </>
}
