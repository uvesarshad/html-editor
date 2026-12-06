// Extra blocks aimed at editing documents (invoices, reports, letters) that
// grapesjs-blocks-basic doesn't cover — it's built for marketing pages, so it
// has video/map embeds but no table, list, or print pagination control.

const icon = (paths) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`

// Exported so Editor.jsx can inject it directly into the canvas as a plain
// <style> tag (not via editor.setStyle()/Css.addRules — see htmlDocument.js
// for why arbitrary CSS is never routed through GrapesJS's own CSS parser).
export const PAGE_BREAK_CSS = `
.pb-marker {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 28px;
  margin: 16px 0;
  border-top: 2px dashed #cbd5e1;
  font: 11px/1 sans-serif;
  color: #94a3b8;
  page-break-after: always;
  break-after: page;
}
@media print {
  .pb-marker { border-color: transparent; color: transparent; }
}
`

export function addDocumentBlocks(editor) {
  const bm = editor.BlockManager
  const category = 'Document'

  bm.add('heading', {
    label: 'Heading',
    category,
    media: icon('<path d="M6 4v16M18 4v16M6 12h12"/>'),
    content: '<h2>Heading</h2>',
  })

  bm.add('bulleted-list', {
    label: 'Bulleted list',
    category,
    media: icon(
      '<line x1="9" y1="6" x2="20" y2="6"/><line x1="9" y1="12" x2="20" y2="12"/><line x1="9" y1="18" x2="20" y2="18"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>'
    ),
    content: '<ul><li>List item one</li><li>List item two</li><li>List item three</li></ul>',
  })

  bm.add('numbered-list', {
    label: 'Numbered list',
    category,
    media: icon(
      '<line x1="10" y1="6" x2="21" y2="6"/><line x1="10" y1="12" x2="21" y2="12"/><line x1="10" y1="18" x2="21" y2="18"/><path d="M4 6h1v4"/><path d="M4.5 14.5c1-1 2-1 2 0s-1 1-2 2h2"/>'
    ),
    content: '<ol><li>List item one</li><li>List item two</li><li>List item three</li></ol>',
  })

  bm.add('table', {
    label: 'Table',
    category,
    media: icon('<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 10h18M3 15h18M9 4v16"/>'),
    content: `<table style="width:100%;border-collapse:collapse;">
      <tr>
        <th style="text-align:left;padding:8px;border-bottom:2px solid #333;">Column 1</th>
        <th style="text-align:left;padding:8px;border-bottom:2px solid #333;">Column 2</th>
        <th style="text-align:left;padding:8px;border-bottom:2px solid #333;">Column 3</th>
      </tr>
      <tr>
        <td style="padding:8px;border-bottom:1px solid #ddd;">Row 1</td>
        <td style="padding:8px;border-bottom:1px solid #ddd;">Row 1</td>
        <td style="padding:8px;border-bottom:1px solid #ddd;">Row 1</td>
      </tr>
      <tr>
        <td style="padding:8px;border-bottom:1px solid #ddd;">Row 2</td>
        <td style="padding:8px;border-bottom:1px solid #ddd;">Row 2</td>
        <td style="padding:8px;border-bottom:1px solid #ddd;">Row 2</td>
      </tr>
    </table>`,
  })

  bm.add('divider', {
    label: 'Divider',
    category,
    media: icon('<line x1="4" y1="12" x2="20" y2="12"/>'),
    content: '<hr style="border:none;border-top:1px solid #ddd;margin:24px 0;" />',
  })

  bm.add('spacer', {
    label: 'Spacer',
    category,
    media: icon('<polyline points="8 7 12 3 16 7"/><polyline points="8 17 12 21 16 17"/><line x1="12" y1="3" x2="12" y2="21"/>'),
    content: '<div style="height:40px;"></div>',
  })

  bm.add('page-break', {
    label: 'Page break',
    category,
    media: icon('<rect x="4" y="3" width="16" height="7" rx="1"/><rect x="4" y="14" width="16" height="7" rx="1"/><line x1="4" y1="11.5" x2="20" y2="11.5" stroke-dasharray="2.5 2.5"/>'),
    content: '<div class="pb-marker">Page break</div>',
  })
}
