import { lazy, Suspense, useEffect, useState } from 'react'
import type { ChangeEvent } from 'react'
import { createRoot } from 'react-dom/client'
import './radar.css'

const InterviewLibrary = lazy(() => import('./InterviewLibrary'))

type Evidence = { source: string; url: string; stars?: number; observedStarGain?: number | null; points?: number; comments?: number }
type Brief = { problem: string; approach: string; example?: { language: string; code: string } }
type Candidate = { title: string; url: string; description: string; evidence: Evidence[]; brief?: Brief }
type Report = { topic?: RadarTopic; windowStart: string; windowEnd: string; successfulQueries: number; candidates: Candidate[]; errors: { source: string; message: string }[] }

type ArchivedWeek = Pick<Report, 'windowStart' | 'windowEnd'> & { week: string; count: number }
const archiveUrl = '/api/radar/reports'
const radarTopics = {
  agent: { title: 'AI Agent 每週雷達', label: 'AI Agent', description: '追蹤 Agent、Harness 與 Context Engineering 的技術演進。' },
  frontend: { title: '前端每週雷達', label: '前端', description: '追蹤 React、Vue、Svelte、Next.js、Vite、Astro 與 Web 平台。' },
  node: { title: 'Node.js 每週雷達', label: 'Node.js', description: '追蹤 Node.js runtime，以及 Express、Fastify、NestJS、Koa、Hono、AdonisJS 和 hapi。' },
}
type RadarTopic = keyof typeof radarTopics
const tabLabels = { agent: radarTopics.agent.label, frontend: radarTopics.frontend.label, node: radarTopics.node.label, interview: 'AI 面試題' }
type RadarTab = keyof typeof tabLabels
const archiveQuery = (topic: RadarTopic) => '?topic=' + topic
const formatDate = new Intl.DateTimeFormat('zh-Hant', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' })
const demo: Report = {
  windowStart: '2026-11-24T01:00:00Z', windowEnd: '2026-12-01T01:00:00Z', successfulQueries: 0, errors: [],
  candidates: [
    {
      title: '用檢查點恢復 Agent 工作流', description: '', url: '',
      evidence: [{ source: 'GitHub', url: '', stars: 840, observedStarGain: 320 }],
      brief: {
        problem: '長任務中途遇到網路錯誤或程序重啟，整條流程重跑會浪費推理成本，也可能重複建立工單等外部操作。',
        approach: '完成一步就保存進度。重啟後從第一個未完成步驟接續，並把同一次操作的冪等鍵傳給支援去重的工具。',
        example: {
          language: 'TypeScript',
          code: `const done = new Set(await store.completedSteps(runId))
for (const step of steps) {
  if (done.has(step.id)) continue
  await step.run({ idempotencyKey: runId + ':' + step.id })
  await store.markCompleted(runId, step.id)
}`,
        },
      },
    },
    {
      title: '用結構化結果引導工具重試', description: '', url: '',
      evidence: [{ source: '官方更新', url: '' }],
      brief: {
        problem: '工具只回傳一段文字時，Agent 得猜操作是否成功。把「等待核准」誤判成暫時失敗，可能讓它反覆執行同一操作。',
        approach: '工具明確回傳成功、可重試或等待核准三種狀態，流程根據狀態決定下一步。',
        example: {
          language: 'TypeScript',
          code: `type ToolResult =
  | { status: 'ok'; receiptId: string }
  | { status: 'retryable'; retryAfterMs: number }
  | { status: 'needsApproval'; requestId: string }`,
        },
      },
    },
    {
      title: '用階段摘要控制長任務上下文', description: '', url: '',
      evidence: [{ source: 'Hacker News', url: '', points: 186, comments: 72 }],
      brief: {
        problem: '每輪都附上完整歷史，會增加延遲和推理成本。直接裁掉舊訊息，又容易遺失早期需求與重要決策。',
        approach: '保留原始任務目標、已確認決策和最近幾輪對話。較早的原始工具結果存成可按需取回的紀錄。',
      },
    },
  ],
}
const date = (value: string) => formatDate.format(new Date(value))
const period = (report: Pick<Report, 'windowStart' | 'windowEnd'>) => date(report.windowStart) + ' – ' + date(report.windowEnd)

function group(source: string) {
  if (source === 'GitHub') return source
  if (source === 'Hacker News' || source === 'DEV Community') return 'Hacker News'
  if (source === 'npm Registry') return '套件發布'
  return '官方更新'
}

function links(value: unknown): value is string {
  return typeof value === 'string' && /^https?:\/\//i.test(value)
}

function isBrief(value: unknown): value is Brief {
  if (!value || typeof value !== 'object') return false
  const brief = value as Brief
  return typeof brief.problem === 'string' && !!brief.problem.trim()
    && typeof brief.approach === 'string' && !!brief.approach.trim()
    && (brief.example === undefined || (!!brief.example
      && typeof brief.example.language === 'string' && typeof brief.example.code === 'string'))
}

function isReport(value: unknown): value is Report {
  if (!value || typeof value !== 'object') return false
  const r = value as Report
  return [r.windowStart, r.windowEnd].every(d => typeof d === 'string' && Number.isFinite(Date.parse(d)))
    && Number.isInteger(r.successfulQueries)
    && Array.isArray(r.errors) && r.errors.every(e => e && typeof e.source === 'string' && typeof e.message === 'string')
    && Array.isArray(r.candidates) && r.candidates.every(c => c && typeof c.title === 'string'
      && typeof c.description === 'string' && (c.brief === undefined || isBrief(c.brief)) && links(c.url) && Array.isArray(c.evidence)
      && c.evidence.length > 0 && c.evidence.every(e => e && typeof e.source === 'string' && links(e.url)))
}

async function getReport(week: string, topic: RadarTopic, signal?: AbortSignal): Promise<Report> {
  const response = await fetch(archiveUrl + '/' + encodeURIComponent(week) + archiveQuery(topic), { signal })
  if (!response.ok) throw new Error('無法讀取週報')
  const report: unknown = await response.json()
  if (!isReport(report)) throw new Error('週報格式無法辨識')
  return report
}

function ReportEntries({ report, example = false }: { report: Report; example?: boolean }) {
  const entries = report.candidates.slice(0, 10)
  return <>
        {!!report.errors.length && <details className="notice"><summary>有 {report.errors.length} 項來源查詢失敗</summary><ul>{report.errors.map((e, i) => <li key={i}>{e.source} · {e.message}</li>)}</ul></details>}
        <div className="count">{entries.length} 條{example ? '示例' : '結果'}</div>
        {entries.length === 0 && <div className="empty">{report.successfulQueries ? '這一週沒有符合條件的結果。' : '沒有可顯示的結果，請檢查來源查詢狀態。'}</div>}
        {entries.map((entry, index) => <article className="card" key={entry.url || index}>
          <div className="evidence">{entry.evidence.map((e, i) => <span key={i} className="signal" data-source={group(e.source)}>
            {group(e.source) === 'GitHub' ? '🔥 熱門專案' : group(e.source) === 'Hacker News' ? '💬 社群討論' : group(e.source) === '套件發布' ? '📦 套件發布' : '🚀 官方更新'}
          </span>)}</div>
          <h2>{entry.url ? <a href={entry.url} target="_blank" rel="noreferrer">{entry.title}</a> : entry.title}</h2>
          {entry.brief ? <>
            <dl className="brief">
              <div><dt>解決什麼問題</dt><dd>{entry.brief.problem}</dd></div>
              <div><dt>怎麼做</dt><dd>{entry.brief.approach}</dd></div>
            </dl>
            {entry.brief.example && <figure className="example">
              <figcaption>程式碼示例 <span>{entry.brief.example.language}</span></figcaption>
              <pre><code>{entry.brief.example.code}</code></pre>
            </figure>}
          </> : <p className="raw"><strong>來源摘要</strong> {entry.description || '請查看原文。'}</p>}
          <div className="sources">{entry.evidence.map((e, i) => <span key={i}>
            {e.url ? <a href={e.url} target="_blank" rel="noreferrer">{e.source}</a> : e.source}
            {typeof e.stars === 'number' && ' · ' + e.stars.toLocaleString() + ' Stars'}
            {typeof e.observedStarGain === 'number' && ' · 淨增 ' + e.observedStarGain.toLocaleString()}
            {typeof e.points === 'number' && ' · ' + e.points + ' 分'}
            {typeof e.comments === 'number' && ' · ' + e.comments + ' 則留言'}
          </span>)}</div>
        </article>)}
  </>
}

function ArchivedReport({ item, topic }: { item: ArchivedWeek; topic: RadarTopic }) {
  const [report, setReport] = useState<Report>()
  const [status, setStatus] = useState('')
  return <details className="history-week" onToggle={async event => {
    if (!event.currentTarget.open || report || status === '載入中…') return
    setStatus('載入中…')
    try {
      setReport(await getReport(item.week, topic))
      setStatus('')
    } catch {
      setStatus('無法讀取這份週報，請收合後再試。')
    }
  }}>
    <summary>{period(item)} <span>{item.count} 條</span></summary>
    {report ? <ReportEntries report={report} /> : <p role="status">{status}</p>}
  </details>
}

function Radar({ tab, chooseTopic }: { tab: RadarTab; chooseTopic: (value: RadarTab) => void }) {
  const topic = tab === 'interview' ? 'agent' : tab
  const profile = radarTopics[topic]
  const [reports, setReports] = useState<Report[]>([])
  const [imported, setImported] = useState<Report>()
  const [latest, setLatest] = useState<Report>()
  const [history, setHistory] = useState<ArchivedWeek[]>([])
  const [archiveStatus, setArchiveStatus] = useState('載入歸檔…')
  const [night, setNight] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  const [message, setMessage] = useState('')
  const report = latest ?? imported ?? (topic === 'agent' ? demo : undefined)
  const example = report === demo

  useEffect(() => {
    if (tab === 'interview') return
    const controller = new AbortController()
    async function loadArchive() {
      try {
        const response = await fetch(archiveUrl + archiveQuery(topic), { signal: controller.signal })
        if (!response.ok) throw new Error('無法讀取歸檔')
        const [first, ...older]: ArchivedWeek[] = await response.json()
        setHistory(older)
        if (first) setLatest(await getReport(first.week, topic, controller.signal))
        setArchiveStatus(first ? '' : '目前沒有已入庫的週報。')
      } catch {
        if (!controller.signal.aborted) setArchiveStatus('目前無法連線到週報歸檔。')
      }
    }
    void loadArchive()
    return () => controller.abort()
  }, [tab, topic])

  async function importReports(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    if (!files.length) return
    const results = await Promise.all(files.map(async file => {
      try {
        const parsed: unknown = JSON.parse(await file.text())
        return isReport(parsed) && (parsed.topic ?? 'agent') === topic ? parsed : null
      } catch {
        return null
      }
    }))
    const valid = results.filter(r => r !== null)
    if (valid.length) {
      setReports(previous => [...new Map([...previous, ...valid].map(r => [r.windowEnd, r])).values()]
        .sort((a, b) => Date.parse(b.windowEnd) - Date.parse(a.windowEnd)))
      setImported(valid.reduce((a, b) => Date.parse(a.windowEnd) > Date.parse(b.windowEnd) ? a : b))
    }
    setMessage(valid.length === files.length ? '已匯入 ' + valid.length + ' 份抓取結果。'
      : '已匯入 ' + valid.length + ' 份結果，' + (files.length - valid.length) + ' 份檔案格式無法辨識。')
  }

  return <main className="radar" data-theme={night ? 'dark' : 'light'}>
    <div className="shell">
      <header className="topbar">
        <div className="identity"><span className="mark" aria-hidden="true">◎</span> Weekly AI Agent Radar</div>
        <div className="actions">
          <button type="button" className="theme" onClick={() => setNight(!night)} aria-label={night ? '切換淺色模式' : '切換深色模式'}>{night ? '☀' : '☾'}</button>
          {tab !== 'interview' && <label className="import">匯入 JSON<input type="file" accept=".json,application/json" multiple onChange={importReports} /></label>}
        </div>
      </header>
      <nav className="radar-topics" aria-label="雷達主題">
        {(Object.keys(tabLabels) as RadarTab[]).map(key =>
          <button key={key} type="button" aria-current={tab === key ? 'page' : undefined}
            onClick={() => chooseTopic(key)}>{tabLabels[key]}</button>)}
      </nav>
      {tab === 'interview' ? <Suspense fallback={<p role="status">載入面試題庫…</p>}><InterviewLibrary /></Suspense> : <>
      <section className="hero" aria-labelledby="hero-title">
        {report && <div className="date"><span aria-hidden="true" />{period(report)}{example && <strong>示例資料</strong>}</div>}
        <h1 id="hero-title">{profile.title}</h1>
        <p>{profile.description}</p>
      </section>
      <section className="results" aria-label="抓取結果">
        <div className="toolbar">
          <h2>本週技術簡報</h2>

        </div>
        {message && <p className="notice" role="status">{message}</p>}
        {report ? <ReportEntries report={report} example={example} /> : <p role="status">{archiveStatus}</p>}
      </section>
      <details className="history">
        <summary>歷史紀錄 <span>{history.length} 期已歸檔</span></summary>
        {archiveStatus && <p role="status">{archiveStatus}</p>}
        {!archiveStatus && !history.length && <p>尚無較早的週報。</p>}
        {history.map(item => <ArchivedReport key={item.week} item={item} topic={topic} />)}
        {reports.map(item => item !== report && <details className="history-week" key={item.windowEnd}>
          <summary>{period(item)} <span>本機預覽</span></summary>
          <ReportEntries report={item} />
        </details>)}
      </details>
      </>}
    </div>
  </main>
}

function RadarApp() {
  const [topic, setTopic] = useState<RadarTab>(() => {
    const current = new URLSearchParams(location.search).get('topic')
    return current === 'frontend' || current === 'node' || current === 'interview' ? current : 'agent'
  })
  return <Radar key={topic} tab={topic} chooseTopic={next => {
    const url = new URL(location.href)
    if (next === 'agent') url.searchParams.delete('topic')
    else url.searchParams.set('topic', next)
    history.replaceState(history.state, '', url)
    setTopic(next)
  }} />
}

createRoot(document.getElementById('root')!).render(<RadarApp />)
