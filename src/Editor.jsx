import { useEffect, useRef, useState } from 'react'
import grapesjs from 'grapesjs'
import presetWebpage from 'grapesjs-preset-webpage'
import blocksBasic from 'grapesjs-blocks-basic'
import 'grapesjs/dist/css/grapes.min.css'
import './grapesjs-theme.css'
import {
  FileCode2,
  FolderOpen,
  Eye,
  EyeOff,
  ExternalLink,
  Download,
  UploadCloud,
  CheckCircle2,
  ImageOff,
} from 'lucide-react'
import { splitDocument, buildDocument } from './htmlDocument'
import { addDocumentBlocks, PAGE_BREAK_CSS } from './documentBlocks'

const PANEL_MIN_WIDTH = 200
const PANEL_MAX_WIDTH = 480

export default function Editor() {
  const canvasEl = useRef(null)
  const workspaceEl = useRef(null)
  const editorRef = useRef(null)
  const docRef = useRef(null) // head/attrs scaffolding for the currently loaded file
  const canvasInjectionsRef = useRef([]) // <link>/<style> tags added per-file, cleared on next load
  const fileInputRef = useRef(null)
  const imageFolderInputRef = useRef(null)
  const toastTimerRef = useRef(null)
  const [fileName, setFileName] = useState(null)
  const [previewing, setPreviewing] = useState(false)
  const [toast, setToast] = useState(null)
  const [missingImages, setMissingImages] = useState([]) // [{ index, src }]

  function showToast(message) {
    clearTimeout(toastTimerRef.current)
    setToast(message)
    toastTimerRef.current = setTimeout(() => setToast(null), 2600)
  }

  useEffect(() => {
    const editor = grapesjs.init({
      container: canvasEl.current,
      height: '100%',
      fromElement: false,
      storageManager: false,
      // Called directly (rather than via `pluginsOpts`, whose key matching
      // doesn't reliably resolve) so options definitely reach each plugin.
      // .default fallback: Vite's interop double-wraps this package's
      // default export as { default: fn } instead of a bare function.
      // useCustomTheme: false stops the webpage preset from injecting its
      // own hardcoded <style> tag with literal hex colors, which otherwise
      // overrides our --gjs-* CSS variable theme (see grapesjs-theme.css).
      plugins: [
        (ed) => (presetWebpage.default || presetWebpage)(ed, { useCustomTheme: false }),
        // video/map dropped: neither renders meaningfully in a printed PDF.
        (ed) =>
          (blocksBasic.default || blocksBasic)(ed, {
            flexGrid: true,
            blocks: ['column1', 'column2', 'column3', 'column3-7', 'text', 'link', 'image'],
          }),
      ],
    })
    addDocumentBlocks(editor)

    // The canvas iframe isn't ready synchronously right after init() returns
    // (Canvas.getDocument() is undefined until this fires) — wait for it.
    editor.on('load', () => {
      // Injected once, directly, and never touched again — see
      // htmlDocument.js for why arbitrary CSS never goes through
      // editor.setStyle().
      const canvasDoc = editor.Canvas.getDocument()
      const pbStyle = canvasDoc.createElement('style')
      pbStyle.textContent = PAGE_BREAK_CSS
      canvasDoc.head.appendChild(pbStyle)
    })

    editorRef.current = editor
    return () => editor.destroy()
  }, [])

  function loadHtml(htmlString, name) {
    const editor = editorRef.current
    const doc = splitDocument(htmlString)
    docRef.current = doc

    const canvasDoc = editor.Canvas.getDocument()

    // Clear whatever the previously loaded file injected — setComponents()
    // replaces the body, but anything we appended to <head> (stylesheet
    // links, the raw <style> tag below) persists across loads otherwise.
    canvasInjectionsRef.current.forEach((el) => el.remove())
    canvasInjectionsRef.current = []

    doc.stylesheetUrls.forEach((href) => {
      const link = canvasDoc.createElement('link')
      link.rel = 'stylesheet'
      link.href = href
      canvasDoc.head.appendChild(link)
      canvasInjectionsRef.current.push(link)
    })

    editor.setComponents(doc.bodyHTML)

    // Injected as a real <style> tag rather than editor.setStyle() — see
    // htmlDocument.js: GrapesJS's own CSS parser silently drops rules with
    // compound class selectors (e.g. ".cat-label.c-seo"), which otherwise
    // renders invisible (or vanishes on export) with no error of any kind.
    //
    // Appended to <body> (last child, after setComponents), not <head>:
    // GrapesJS injects its own base canvas stylesheet (a plain
    // `body { background-color: #fff }` reset plus scrollbar styling) as the
    // first child of <body>. A same-specificity `body {...}` rule anywhere
    // in <head> always precedes it in document order and so always loses
    // the cascade — which silently overrode this file's own
    // `@media screen { body { background: var(--grey-100) } }` rule.
    // Placing ours later in <body> lets it win instead.
    const styleEl = canvasDoc.createElement('style')
    styleEl.textContent = doc.styleText
    canvasDoc.body.appendChild(styleEl)
    canvasInjectionsRef.current.push(styleEl)
    setFileName(name)
    setMissingImages(doc.relativeImages)
    showToast(`Loaded ${name}`)
  }

  function handleFileChosen(e) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => loadHtml(String(reader.result), file.name)
    reader.readAsText(file)
    e.target.value = ''
  }

  // The file input only ever gave us the HTML itself, never the sibling
  // images it references by relative path (browsers don't expose a file's
  // folder). This lets the user point at that folder separately so those
  // images can be matched up by filename and patched in as blob URLs.
  function handleImageFolderChosen(e) {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (!files.length) return

    const byName = new Map(files.map((f) => [f.name, f]))
    // Go through GrapesJS's component model (not the raw canvas DOM) so the
    // change is reflected on export too — editor.getHtml() serializes from
    // the model, which a direct DOM edit never touches.
    const imgComponents = editorRef.current.getWrapper().find('img')

    const stillMissing = []
    missingImages.forEach(({ index, src }) => {
      const basename = src.split('/').pop()
      const match = byName.get(basename)
      const comp = imgComponents[index]
      if (match && comp) {
        comp.set('src', URL.createObjectURL(match))
      } else {
        stillMissing.push({ index, src })
      }
    })

    setMissingImages(stillMissing)
    const fixedCount = missingImages.length - stillMissing.length
    if (fixedCount > 0) showToast(`Fixed ${fixedCount} image${fixedCount === 1 ? '' : 's'}`)
  }

  async function handleDownload() {
    const editor = editorRef.current
    const doc = docRef.current
    if (!editor || !doc) return
    const html = await buildDocument(doc, editor)
    const blob = new Blob([html], { type: 'text/html' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileName || 'edited.html'
    a.click()
    URL.revokeObjectURL(url)
    showToast(`Downloaded ${a.download}`)
  }

  async function handlePreview() {
    const editor = editorRef.current
    const doc = docRef.current
    if (!editor || !doc) return
    const html = await buildDocument(doc, editor)
    const blob = new Blob([html], { type: 'text/html' })
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank')
  }

  // Drag-resizes the GrapesJS side panel by writing --gjs-left-width
  // directly (bypassing React state) for a lag-free drag; both GrapesJS's
  // panel CSS and the handle's own position read this same variable — see
  // the .workspace rule in index.css.
  function handlePanelResizeStart(e) {
    e.preventDefault()
    const workspace = workspaceEl.current
    const handle = e.currentTarget
    const startX = e.clientX
    const startWidth = parseFloat(getComputedStyle(workspace).getPropertyValue('--gjs-left-width'))

    handle.classList.add('is-dragging')
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'

    function onMove(ev) {
      const next = startWidth + (startX - ev.clientX)
      const clamped = Math.min(PANEL_MAX_WIDTH, Math.max(PANEL_MIN_WIDTH, next))
      workspace.style.setProperty('--gjs-left-width', `${clamped}px`)
    }
    function onUp() {
      handle.classList.remove('is-dragging')
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  function togglePreviewMode() {
    const editor = editorRef.current
    const next = !previewing
    // Force the outline state explicitly rather than toggling blindly, since
    // the command's initial active/inactive state isn't guaranteed.
    if (next) editor.stopCommand('sw-visibility')
    else editor.runCommand('sw-visibility')
    setPreviewing(next)
  }

  return (
    <div className={`app-shell${previewing ? ' is-previewing' : ''}`}>
      <header className="toolbar">
        <div className="brand">
          <span className="brand-mark">
            <FileCode2 size={15} strokeWidth={2.25} />
          </span>
          HTML Editor
        </div>

        <div className="toolbar-divider" />

        <div className={`file-pill${fileName ? '' : ' empty'}`}>
          <FileCode2 size={13} />
          {fileName || 'No file loaded'}
        </div>

        <div className="toolbar-spacer" />

        <div className="toolbar-actions">
          <button className="btn" onClick={() => fileInputRef.current.click()}>
            <FolderOpen size={15} />
            Open HTML…
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".html,.htm,text/html"
            hidden
            onChange={handleFileChosen}
          />

          <div className="toolbar-divider" />

          <button
            className={`btn${previewing ? ' is-active' : ''}`}
            onClick={togglePreviewMode}
            disabled={!fileName}
          >
            {previewing ? <EyeOff size={15} /> : <Eye size={15} />}
            {previewing ? 'Exit preview' : 'Live preview'}
          </button>
          <button className="btn" onClick={handlePreview} disabled={!fileName}>
            <ExternalLink size={15} />
            Preview in new tab
          </button>

          <div className="toolbar-divider" />

          <button className="btn btn-primary" onClick={handleDownload} disabled={!fileName}>
            <Download size={15} />
            Download HTML
          </button>
        </div>
      </header>

      {missingImages.length > 0 && (
        <div className="banner">
          <ImageOff size={15} />
          {missingImages.length} image{missingImages.length === 1 ? '' : 's'} couldn't load —
          they're referenced by a relative path your browser can't reach from a single file.
          <button className="btn banner-action" onClick={() => imageFolderInputRef.current.click()}>
            Add images…
          </button>
          <input
            ref={imageFolderInputRef}
            type="file"
            webkitdirectory=""
            multiple
            hidden
            onChange={handleImageFolderChosen}
          />
        </div>
      )}

      <div className="workspace" ref={workspaceEl}>
        <div ref={canvasEl} className="canvas-container" />
        <div className="panel-resize-handle" onMouseDown={handlePanelResizeStart} />
        {!fileName && (
          <div className="empty-state">
            <div className="empty-card">
              <span className="empty-icon">
                <UploadCloud size={26} />
              </span>
              <h2>No document loaded</h2>
              <p>
                Open the HTML file your AI chat generated for the PDF and start editing text,
                images, and layout visually.
              </p>
              <button className="btn" onClick={() => fileInputRef.current.click()}>
                <FolderOpen size={15} />
                Browse files
              </button>
            </div>
          </div>
        )}
      </div>

      {toast && (
        <div className="toast">
          <CheckCircle2 size={16} />
          {toast}
        </div>
      )}
    </div>
  )
}
