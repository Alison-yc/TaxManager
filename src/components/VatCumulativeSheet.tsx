import { useMemo, useState } from 'react'
import { utils, type Range, type WorkSheet } from 'xlsx'
import { cellDisplay } from '../lib/vatCumulativeWorkbook'

function layout(sheet: WorkSheet) {
  const rows = new Map<number, { c: number; text: string }[]>()
  let lastRow = -1
  let lastCol = -1
  for (const entry of Object.keys(sheet)) {
    if (!/^[A-Z]+[1-9]\d*$/.test(entry)) continue
    const text = cellDisplay(sheet[entry])
    if (!text.trim()) continue
    const { r, c } = utils.decode_cell(entry)
    lastRow = Math.max(lastRow, r)
    lastCol = Math.max(lastCol, c)
    if (!rows.has(r)) rows.set(r, [])
    rows.get(r)?.push({ c, text })
  }
  const titleRow = Math.min(...rows.keys())
  const heading: string[] = []
  let tableStart = Number.isFinite(titleRow) ? titleRow + 1 : 0
  const title = rows.get(titleRow)?.sort((a, b) => a.c - b.c).map(({ text }) => text).join(' ') ?? ''
  if (rows.get(titleRow)?.length === 1 &&
      /^(增值税|附列资料)/.test(title) && !/所属期/.test(title)) {
    heading.push(title)
    for (; tableStart <= titleRow + 4; tableStart++) {
      const row = rows.get(tableStart)
      if (!row?.length) continue
      const labels = row.map(({ text }) => text.trim())
      if (!labels.every((text) => /所属期|纳税人名称|金额单位|^[（(]|^(一般|小规模)纳税人|附加税费情况表/.test(text))) break
      heading.push(...labels)
    }
  } else {
    tableStart = Number.isFinite(titleRow) ? titleRow : 0
  }
  const merges = (sheet['!merges'] ?? []).filter((range) => range.s.r >= tableStart &&
    range.s.r <= lastRow && range.s.c <= lastCol)
  for (const range of merges) {
    if (!cellDisplay(sheet[utils.encode_cell(range.s)]).trim()) continue
    lastRow = Math.max(lastRow, range.e.r)
    lastCol = Math.max(lastCol, range.e.c)
  }
  // Retain meaningful merged rows, but omit Excel's entirely empty spacer rows.
  const meaningful = new Set(rows.keys())
  for (const range of merges) {
    if (!cellDisplay(sheet[utils.encode_cell(range.s)]).trim()) continue
    for (let r = range.s.r; r <= range.e.r; r++) meaningful.add(r)
  }
  const visibleRows = [...meaningful].filter((r) => r >= tableStart && r <= lastRow).sort((a, b) => a - b)
  const headerRows = new Set<number>()
  let inHeader = true
  for (const r of visibleRows) {
    const values = rows.get(r) ?? []
    const hasAmount = values.some(({ text }) => /^-?[\d,]+\.\d{2}\s*$/.test(text))
    if (values.length === 1 && /^[一二三四五六七八九十]+[、，]/.test(values[0].text.trim())) inHeader = true
    if (hasAmount) inHeader = false
    if (inHeader && values.length) headerRows.add(r)
  }
  return { lastCol, tableStart, heading, merges, visibleRows, headerRows }
}

export function VatCumulativeSheet({ name, sheet }: { name: string; sheet: WorkSheet }) {
  const { lastCol, tableStart, heading, merges, visibleRows, headerRows } = useMemo(() => layout(sheet), [sheet])
  const batch = Math.min(220, Math.max(20, Math.floor(6000 / Math.max(1, lastCol + 1))))
  const [limit, setLimit] = useState(batch)
  const displayedRows = visibleRows.slice(0, limit)
  const lastVisible = displayedRows.at(-1) ?? -1
  const groups = (() => {
    const anchors = new Map<string, Range & { rowSpan: number; source: string }>()
    const hidden = new Set<string>()
    for (const { s, e } of merges) {
      const retained = visibleRows.filter((r) => r >= s.r && r <= e.r && r <= lastVisible)
      if (!retained.length) continue
      const start = { r: retained[0], c: s.c }
      const end = { r: retained[retained.length - 1], c: Math.min(lastCol, e.c) }
      anchors.set(utils.encode_cell(start), { s: start, e: end, rowSpan: retained.length, source: utils.encode_cell(s) })
      for (const row of retained) {
        for (let col = s.c; col <= end.c; col++) {
          if (row !== start.r || col !== start.c) hidden.add(utils.encode_cell({ r: row, c: col }))
        }
      }
    }
    return { anchors, hidden }
  })()

  const title = heading[0] ?? name
  const subtitle = heading.slice(1).filter((text) => !/所属期|纳税人名称|金额单位/.test(text))
  const meta = heading.slice(1).filter((text) => /所属期|纳税人名称/.test(text))
  const unit = heading.find((text) => /金额单位/.test(text)) ?? '金额单位：元（列至角分）'
  const cols = Array.from({ length: lastCol + 1 }, (_, col) => col)
  const isMain = name === '主表' && cols.length === 7
  const mainWidths = [8, 24, 16, 13, 13, 13, 13]
  const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const amountWidths = cols.map(() => 0)
  for (const address of Object.keys(sheet)) {
    if (!/^[A-Z]+[1-9]\d*$/.test(address)) continue
    const cell = sheet[address]
    const { c } = utils.decode_cell(address)
    if (c <= lastCol && /^\d[A-Z]\d{2}/.test(cellDisplay(cell).trim())) amountWidths[c] = Math.max(amountWidths[c], 80)
    if (cell?.t !== 'n' || !/^-?\d+\.\d{2}$/.test(cellDisplay(cell).trim())) continue
    if (c <= lastCol) amountWidths[c] = Math.max(amountWidths[c], money.format(Number(cell.v)).length * 7.5 + 20)
  }
  const widths = cols.map((col) => {
    if (/^附列资料[（(]一[）)]$/.test(name) && cols.length >= 20) {
      return Math.max([55, 55, 100, 90, 65][col] ?? 105, amountWidths[col])
    }
    return Math.max(48, amountWidths[col], Math.min(cols.length >= 15 ? 170 : 440,
      (sheet['!cols']?.[col]?.wpx ?? 170) * .52))
  })



  return (
    <section aria-label={name}>
      <details className="vat-cum-sheet-heading" open>
        <summary>{title}</summary>
        {subtitle.map((line, i) => <div className="vat-cum-subtitle" key={i}>{line}</div>)}
        <div className="vat-cum-sheet-meta">
          <div>{meta.map((line, i) => <p key={i}>{line}</p>)}</div>
          {heading.length > 0 && <span>{unit}</span>}
        </div>
      </details>
      {lastVisible < tableStart ? <p className="vat-cum-status">这张工作表暂无数据。</p> : (
        <div className="vat-cum-table-scroll" tabIndex={0} aria-label={name + '表格区域'}>
          <table className="vat-cum-sheet-table" aria-label={name} style={{ minWidth: isMain ? 1000 : widths.reduce((sum, width) => sum + width, 0) }}>
            <colgroup>{cols.map((c) => <col key={c} style={{ width: isMain ? mainWidths[c] + '%' : widths[c] }} />)}</colgroup>
            <tbody>
              {displayedRows.map((r) => (
                <tr key={r} className={headerRows.has(r) ? 'vat-cum-grid-head' : undefined}>
                  {cols.map((c) => {
                    const address = utils.encode_cell({ r, c })
                    if (groups.hidden.has(address)) return null
                    const merge = groups.anchors.get(address)
                    const cell = sheet[merge?.source ?? address]
                    const text = cellDisplay(cell)
                    const isAmount = !cell?.f && cell?.t === 'n' && /^-?\d+\.\d{2}$/.test(text.trim())
                    const Tag = headerRows.has(r) ? 'th' : 'td'
                    const centered = cell?.t === 'n' || /^[-—–]+$/.test(text.trim()) ||
                      /^\d[A-Z]\d{2}/.test(text.trim()) || /^合\s*计$/.test(text.trim()) ||
                      (merge && merge.rowSpan > 1)
                    return <Tag key={c} colSpan={merge && merge.e.c - c + 1} rowSpan={merge?.rowSpan}
                      className={isAmount ? 'vat-cum-number' : text.trim() && !/^[-—–]+$/.test(text) ? 'vat-cum-label' + (centered ? ' vat-cum-centered' : '') : 'vat-cum-centered'}>
                      {isAmount ? money.format(Number(cell.v)) : text}
                    </Tag>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {displayedRows.length < visibleRows.length && (
        <button type="button" className="vat-cum-more" onClick={() => setLimit((value) => value + batch)}>
          显示更多行（已显示至第 {lastVisible + 1} 行）
        </button>
      )}
    </section>
  )
}
