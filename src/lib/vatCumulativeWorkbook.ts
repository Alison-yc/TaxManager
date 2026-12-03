import { read, utils, type CellObject, type WorkSheet } from 'xlsx'

export function readVatWorkbook(buffer: ArrayBuffer) {
  return read(buffer, { type: 'array', cellStyles: true })
}

export function cellDisplay(cell?: CellObject): string {
  if (!cell) return ''
  return cell?.w ?? (cell?.v === undefined && cell?.f ? '=' + cell.f : utils.format_cell(cell))
}

function normalize(text: string) {
  return text.normalize('NFKC').replace(/\s/g, '')
}

function isCellAddress(key: string) {
  return /^[A-Z]+[1-9]\d*$/.test(key)
}

export function dateValues(text: string): string[] {
  return Array.from(text.matchAll(/(?<!\d)(20\d{2})(?:年|[-/.])?(\d{1,2})(?:月|[-/.])?(\d{1,2})日?(?!\d)/g))
    .map(([, y, m, d]) => y + '-' + m.padStart(2, '0') + '-' + d.padStart(2, '0'))
    .filter((value) => {
      const date = new Date(value + 'T00:00:00Z')
      return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
    })
}

export function headerRows(sheet: WorkSheet) {
  const rows: string[][] = []
  for (const address of Object.keys(sheet)) {
    if (!isCellAddress(address)) continue
    const { r } = utils.decode_cell(address)
    if (r >= 10) continue
    const value = cellDisplay(sheet[address]).trim()
    if (value) (rows[r] ??= []).push(value)
  }
  return rows
}

function amountCents(cell: CellObject | undefined): number | null {
  if (!cell || cell.v == null || cell.t === 'e') return null
  const value = normalize(String(cell.v)).replace(/,/g, '')
  if (/^[-—–]+$/.test(value)) return 0
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(value)) return null
  const cents = Math.round(Number(value) * 100)
  return Number.isSafeInteger(cents) ? cents : null
}

export function readPayable(main: WorkSheet): number | null {
  const headers = headerRows(main)
  const range = utils.decode_range(main['!ref'] ?? 'A1')
  let firstAmountCol: number | undefined
  let endAmountCol: number | undefined
  for (let row = range.s.r; row < headers.length; row++) {
    const columns = Array.from({ length: range.e.c - range.s.c + 1 }, (_, i) => range.s.c + i)
      .map((c) => normalize(cellDisplay(main[utils.encode_cell({ r: row, c })])))
    const start = columns.findIndex((text) => /^(本期|本月数)$/.test(text))
    const end = columns.findIndex((text) => /^(本年累计|本年累计数)$/.test(text))
    if (start >= 0 && end > start) {
      firstAmountCol = start + range.s.c
      endAmountCol = end + range.s.c
      break
    }
  }
  if (firstAmountCol === undefined || endAmountCol === undefined) return null

  const rows = new Map<string, number>()
  for (const address of Object.keys(main)) {
    if (!isCellAddress(address)) continue
    const { r, c } = utils.decode_cell(address)
    if (c >= firstAmountCol) continue
    const code = /^(0C02|0D01|0D02|0D03)(?:[=(]|$)/.exec(normalize(cellDisplay(main[address])))?.[1]
    if (code) rows.set(code, r)
  }
  if (!rows.has('0C02')) return null
  const surchargeRows = ['0D01', '0D02', '0D03'].filter((code) => rows.has(code)).length
  if (surchargeRows !== 3) return null

  let total = 0
  for (const row of rows.values()) {
    for (let c = firstAmountCol; c < endAmountCol; c++) {
      const amount = amountCents(main[utils.encode_cell({ r: row, c })])
      if (amount === null) return null
      total += amount
    }
  }
  return Number.isSafeInteger(total) ? total / 100 : null
}

export type VatWorkbookSummary = {
  taxpayer: string
  period_start: string
  period_end: string
  filed_on: string
  correction_type: string
  filing_attribute: string
  payable_amount: number | null
  sheet_names: string[]
}

export async function inspectVatWorkbook(file: File): Promise<VatWorkbookSummary> {
  if (!/\.(xlsx|xls)$/i.test(file.name)) throw new Error('请选择 .xlsx 或 .xls 工作簿。')
  if (!file.size || file.size > 20 * 1024 * 1024) throw new Error('请选择不超过 20 MB 的非空 Excel 文件。')

  let workbook
  try {
    workbook = readVatWorkbook(await file.arrayBuffer())
  } catch {
    throw new Error('Excel 读取失败，请检查文件是否损坏或加密。')
  }

  const sheetNames = workbook.SheetNames
  const mainName = sheetNames.find((name) => normalize(name) === '主表') ??
    sheetNames.find((name) => headerRows(workbook.Sheets[name])
      .flat().some((text) => /增值税及附加税费申报表主表/.test(normalize(text))))
  if (!mainName || !workbook.Sheets[mainName]) throw new Error('未识别到增值税及附加税费申报表主表。')

  const main = workbook.Sheets[mainName]
  const heading = headerRows(main).flat()
  if (!heading.some((text) => /增值税及附加税费申报表/.test(normalize(text)))) {
    throw new Error('主表标题与增值税及附加税费累计申报表不匹配。')
  }

  function field(label: RegExp) {
    const row = heading.findIndex((text) => label.test(text))
    if (row < 0) return ''
    const value = heading[row].replace(label, '').replace(/^\s*[:：]\s*/, '').trim()
    return value || heading[row + 1] || ''
  }

  const periodText = heading.find((value) => /税(?:[（(]费[）)])?款所属期/.test(value))
  const dates = dateValues(periodText ?? '')
  const [start, end] = dates.length >= 2 ? dates : dateValues(file.name)
  return {
    taxpayer: field(/^纳税人名称/),
    period_start: start ?? '',
    period_end: end ?? '',
    filed_on: dateValues(field(/^申报日期/))[0] ?? '',
    correction_type: field(/^更正类型/),
    filing_attribute: field(/^申报属性/),
    payable_amount: readPayable(main),
    sheet_names: sheetNames,
  }
}
