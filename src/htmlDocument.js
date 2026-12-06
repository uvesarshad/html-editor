// Splits an arbitrary HTML document (as produced by an AI chat for PDF export)
// into the pieces GrapesJS needs (editable body markup + CSS) plus the
// surrounding scaffolding (head metadata, external stylesheets, root
// attributes) that has to be preserved untouched and stitched back on export.

function attrsToString(el) {
  return Array.from(el.attributes)
    .map((a) => ` ${a.name}="${a.value}"`)
    .join('')
}

// A file <input> only ever gives us the one HTML file, never the sibling
// images it references by relative path (assets/logo.png) — the browser has
// no access to that folder. Anything not already resolvable on its own
// (absolute URL / data / blob) is recorded here so the UI can ask the user
// to supply those files separately and patch the src in afterward.
const RESOLVABLE_SRC = /^(https?:|data:|blob:|\/\/)/i

export function splitDocument(htmlString) {
  const doc = new DOMParser().parseFromString(htmlString, 'text/html')

  const styleText = Array.from(doc.querySelectorAll('style'))
    .map((s) => s.textContent)
    .join('\n')
  doc.querySelectorAll('style').forEach((s) => s.remove())

  const stylesheetUrls = Array.from(
    doc.querySelectorAll('link[rel="stylesheet"][href]')
  ).map((link) => link.getAttribute('href'))
  doc.querySelectorAll('link[rel="stylesheet"]').forEach((l) => l.remove())

  // Whatever is left in <head> (title, meta, fonts, non-stylesheet links)
  // gets passed through untouched on export.
  const headExtraHTML = doc.head.innerHTML.trim()

  const relativeImages = Array.from(doc.querySelectorAll('img')).reduce((acc, img, index) => {
    const src = img.getAttribute('src') || ''
    if (src && !RESOLVABLE_SRC.test(src)) acc.push({ index, src })
    return acc
  }, [])

  return {
    htmlAttrs: attrsToString(doc.documentElement),
    bodyAttrs: attrsToString(doc.body),
    headExtraHTML,
    styleText,
    stylesheetUrls,
    relativeImages,
    bodyHTML: doc.body.innerHTML,
  }
}

// blob: URLs (created for locally-supplied replacement images) only resolve
// inside this browser tab/session, so a downloaded file referencing them
// would show broken images the moment it's opened anywhere else. Inline them
// as data URIs so the exported HTML is fully self-contained.
async function inlineBlobImages(html) {
  if (!html.includes('blob:')) return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const imgs = Array.from(doc.querySelectorAll('img[src^="blob:"]'))
  await Promise.all(
    imgs.map(async (img) => {
      try {
        const res = await fetch(img.getAttribute('src'))
        const blob = await res.blob()
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result)
          reader.onerror = reject
          reader.readAsDataURL(blob)
        })
        img.setAttribute('src', dataUrl)
      } catch {
        // Leave it as a blob: URL if it can't be read (e.g. already revoked).
      }
    })
  )
  return doc.body.innerHTML
}

export async function buildDocument(doc, editor, extraCss = '') {
  let bodyContent = editor.getHtml()

  // The original stylesheet is injected straight into the canvas as a real
  // <style> tag (see Editor.jsx) rather than round-tripped through
  // editor.setStyle() / editor.getCss() — GrapesJS's own CSS parser silently
  // drops rules with compound class selectors (e.g. ".cat-label.c-seo",
  // common in AI-generated CSS), which would otherwise vanish on export.
  // editor.getCss() here only reflects new rules added via the Style
  // Manager while editing, which layer on top as (higher-specificity) ID
  // selector overrides.
  const css = [doc.styleText, extraCss, editor.getCss()].filter(Boolean).join('\n')

  // GrapesJS's root wrapper component serializes as its own <body> tag, so
  // getHtml() comes back as "<body ...>...</body>" rather than just the
  // inner markup. Unwrap it so it doesn't nest inside the <body> we add
  // below (which carries the original document's body attributes).
  const bodyMatch = bodyContent.match(/^<body[^>]*>([\s\S]*)<\/body>\s*$/i)
  if (bodyMatch) bodyContent = bodyMatch[1]

  bodyContent = await inlineBlobImages(bodyContent)

  return `<!DOCTYPE html>
<html${doc.htmlAttrs}>
<head>
${doc.headExtraHTML}
<style>
${css}
</style>
</head>
<body${doc.bodyAttrs}>
${bodyContent}
</body>
</html>
`
}
