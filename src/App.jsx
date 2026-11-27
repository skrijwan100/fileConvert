import { useRef, useState } from 'react'
import {
  Archive, Check, CloudUpload, Columns2, Download, FileImage, FileText, Files, Image,
  Layers, LoaderCircle, LockKeyhole, ShieldCheck, SlidersHorizontal, X,
} from 'lucide-react'
import { convertFile, downloadImages, fileKind, supportedExtensions } from './converter'
import A4Combiner from './A4Combiner'

const tabs = ['Image Converter', 'A4 Picture Combiner']
const formatSize = (bytes) => `${new Intl.NumberFormat('en', { maximumFractionDigits: 2 }).format(bytes / 1000)} KB`

function App() {
  const [tab, setTab] = useState(0)
  const [files, setFiles] = useState([])
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState('')
  const input = useRef(null)
  const dragDepth = useRef(0)
  const converting = useRef(false)
  const nextFileId = useRef(0)
  const tabButtons = useRef([])
  const images = files.flatMap(({ outputs }) => outputs ?? [])
  const completed = files.filter(({ status }) => status === 'ready').length

  function updateFile(id, changes) {
    setFiles((current) => current.map((entry) => entry.id === id ? { ...entry, ...changes } : entry))
  }

  async function addFiles(selection) {
    if (!selection.length || converting.current) return
    const entries = Array.from(selection, (file) => ({
      id: nextFileId.current++, file, status: 'queued',
    }))
    converting.current = true
    setBusy(true)
    setDownloadError('')
    setFiles((current) => [...current, ...entries])

    try {
      for (const { id, file } of entries) {
        updateFile(id, { status: 'working' })
        try {
          const outputs = await convertFile(file, (progress) => updateFile(id, { progress }))
          updateFile(id, { status: 'ready', outputs })
        } catch (error) {
          updateFile(id, { status: 'error', error: error.message || 'This file could not be converted.' })
        }
      }
    } finally {
      converting.current = false
      setBusy(false)
    }
  }

  function onDragEnter(event) {
    event.preventDefault()
    if (event.dataTransfer.types.includes('Files')) {
      dragDepth.current += 1
      setDragging(true)
    }
  }

  function onDragLeave(event) {
    event.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (!dragDepth.current) setDragging(false)
  }

  function onDrop(event) {
    event.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    if (!downloading) addFiles(event.dataTransfer.files)
  }

  async function onDownload() {
    if (!images.length || busy || downloading) return
    setDownloading(true)
    setDownloadError('')
    try {
      await downloadImages(images)
    } catch {
      setDownloadError('The ZIP could not be created. Please try again.')
    } finally {
      setDownloading(false)
    }
  }

  function onTabKeyDown(event) {
    const next = { ArrowLeft: 1 - tab, ArrowRight: 1 - tab, Home: 0, End: 1 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    setTab(next)
    tabButtons.current[next]?.focus()
  }

  return (
    <div className="app-shell min-h-screen flex flex-col">
      <header className="site-header">
        <div className="page-width header-content flex items-center justify-between">
          <a className="brand inline-flex items-center gap-3" href="./" aria-label="FileFrame home">
            <span className="brand-icon"><Layers size={21} strokeWidth={2.25} /></span>
            <span>File<span className="brand-accent">Frame</span></span>
          </a>
          <span className="private-label inline-flex items-center gap-1.5"><ShieldCheck size={15} /> Private by design</span>
        </div>
      </header>

      <main className="page-width w-full flex-1 pb-8">
        <section className="hero text-center">
          <h1>{tab === 0 ? 'File to Image Converter' : 'A4 Picture Combiner'}</h1>
          {tab === 0
            ? <p>Turn multiple documents and photos into optimized JPGs.<br className="hidden sm:block" /> Every image is between 100 and 300 KB, ready in one ZIP.</p>
            : <p>Fit two pictures onto one A4 page and download it as a 100–300 KB JPG.</p>}
        </section>

        <div className="workspace">
          <div className="tab-list flex items-center gap-2" role="tablist" aria-label="FileFrame tools" onKeyDown={onTabKeyDown}>
            {tabs.map((label, index) => {
              const Icon = index === 0 ? FileImage : Columns2
              return (
                <button
                  key={label} ref={(element) => { tabButtons.current[index] = element }}
                  type="button" id={`tab-${index}`} role="tab" aria-selected={tab === index}
                  aria-controls={`panel-${index}`} tabIndex={tab === index ? 0 : -1}
                  className={`tab-button inline-flex items-center gap-2 ${tab === index ? 'active' : ''}`}
                  onClick={() => setTab(index)}
                >
                  <Icon size={17} /> {label}
                </button>
              )
            })}
          </div>

          <section id="panel-0" role="tabpanel" aria-labelledby="tab-0" hidden={tab !== 0} tabIndex={0}>
            <div className="workspace-grid grid gap-5">
              <section className="card upload-card">
                <div className="card-heading">
                  <h2>Upload files</h2>
                  <p>Add your documents and images in a single batch.</p>
                </div>
                <div
                  className={`drop-zone flex flex-col items-center justify-center text-center ${dragging ? 'dragging' : ''}`}
                  onDragEnter={onDragEnter} onDragLeave={onDragLeave} onDrop={onDrop}
                  onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = busy || downloading ? 'none' : 'copy' }}
                >
                  <span className="upload-icon"><CloudUpload size={30} strokeWidth={1.75} /></span>
                  <h3>Drag and drop files here</h3>
                  <p>or choose them from your device</p>
                  <input
                    ref={input} type="file" multiple hidden aria-label="Choose files"
                    accept={supportedExtensions.map((extension) => `.${extension}`).join(',')}
                    onChange={(event) => { addFiles(event.target.files); event.target.value = '' }}
                  />
                  <button type="button" className="primary-button inline-flex items-center gap-2" disabled={busy || downloading} onClick={() => input.current?.click()}>
                    {busy ? <LoaderCircle size={17} className="animate-spin" /> : <Files size={17} />}
                    {busy ? 'Converting…' : 'Choose files'}
                  </button>
                </div>
                <div className="formats flex flex-wrap items-center gap-2">
                  <span>Supported formats</span>
                  {['PDF', 'DOC', 'DOCX', 'JPG', 'PNG', 'WEBP'].map((format) => (
                    <span className="format-chip" key={format}>{format}</span>
                  ))}
                  <details className="more-formats">
                    <summary>More</summary>
                    <p>BMP, GIF, AVIF, ODT, RTF, TXT, XLS, XLSX, PPT, PPTX</p>
                  </details>
                </div>
              </section>

              <aside className="card output-card">
                <div className="card-heading output-heading flex items-center gap-3">
                  <span className="output-icon"><SlidersHorizontal size={19} /></span>
                  <h2>Output details</h2>
                </div>
                <dl className="output-list">
                  <div><dt><Image size={17} /> Image format</dt><dd>JPG</dd></div>
                  <div><dt><SlidersHorizontal size={17} /> Size per image</dt><dd className="size-value">100–300 KB</dd></div>
                  <div><dt><FileText size={17} /> Document pages</dt><dd>1 JPG per page</dd></div>
                  <div><dt><Archive size={17} /> Download</dt><dd>ZIP archive</dd></div>
                </dl>
                <div className="privacy-note flex items-start gap-2.5">
                  <LockKeyhole size={16} className="shrink-0" />
                  <p>Your files stay in your browser.</p>
                </div>
              </aside>
            </div>

            <section className="card queue-card">
              <div className="queue-heading flex flex-wrap items-center justify-between gap-3">
                <div className="card-heading">
                  <h2>File queue <span className="count-badge">{files.length}</span></h2>
                  <p aria-live="polite">{files.length ? `${completed} of ${files.length} files converted · ${images.length} ${images.length === 1 ? 'image' : 'images'} ready` : 'Track your conversions and download your images.'}</p>
                </div>
                <button type="button" className="download-button inline-flex items-center gap-2" onClick={onDownload} disabled={busy || downloading || !images.length}>
                  {downloading ? <LoaderCircle size={17} className="animate-spin" /> : <Download size={17} />}
                  {downloading ? 'Creating ZIP…' : 'Download ZIP'}
                </button>
              </div>
              {downloadError && <p className="download-error" role="alert">{downloadError}</p>}
              {files.length ? (
                <ul className="file-list">
                  {files.map(({ id, file, status, outputs, error, progress }) => {
                    const Icon = fileKind(file) === 'image' ? FileImage : FileText
                    return (
                      <li className="file-row flex items-center gap-3" key={id}>
                        <span className="file-icon"><Icon size={20} /></span>
                        <div className="min-w-0 flex-1">
                          <p className="file-name break-all">{file.name}</p>
                          <p className={`file-detail ${error ? 'file-error' : ''}`}>
                            {error || (outputs
                              ? outputs.length === 1 ? formatSize(outputs[0].blob.size) + ' JPG' : `${outputs.length} JPGs`
                              : progress || formatSize(file.size))}
                          </p>
                          {outputs?.length > 1 && (
                            <details className="page-details">
                              <summary>Image sizes</summary>
                              <ul>
                                {outputs.map(({ name, blob }, index) => <li key={name}>Page {index + 1} · {formatSize(blob.size)}</li>)}
                              </ul>
                            </details>
                          )}
                        </div>
                        <span className={`file-status ${status}`} role="status">
                          {status === 'ready' && <Check size={15} />}
                          {status === 'working' && <LoaderCircle size={15} className="animate-spin" />}
                          {{ queued: 'Queued', working: 'Converting', ready: 'Ready', error: 'Failed' }[status]}
                        </span>
                        <button
                          type="button" className="remove-button"
                          aria-label={`Remove ${file.name}`} disabled={busy || downloading}
                          onClick={() => { setFiles((current) => current.filter((entry) => entry.id !== id)); setDownloadError('') }}
                        >
                          <X size={18} />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <div className="empty-queue flex flex-col items-center justify-center text-center">
                  <Files size={24} strokeWidth={1.65} />
                  <p>No files added yet</p>
                  <span>Your selected files will appear here.</span>
                </div>
              )}
            </section>
          </section>

          <section id="panel-1" role="tabpanel" aria-labelledby="tab-1" hidden={tab !== 1} tabIndex={0}>
            <A4Combiner />
          </section>
        </div>
      </main>
    </div>
  )
}

export default App
