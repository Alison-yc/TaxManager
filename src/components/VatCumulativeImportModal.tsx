import dayjs from 'dayjs'
import { QueryDatePicker } from './QueryDatePicker'
import { useState } from 'react'
import { Alert, Input, Modal } from 'antd'
import { dateValues, type VatWorkbookSummary } from '../lib/vatCumulativeWorkbook'

export type VatImportDraft = {
  id: string
  file: File
  summary: VatWorkbookSummary
}

export function VatCumulativeImportModal({ draft, onCancel, onSave }: {
  draft: VatImportDraft
  onCancel: () => void
  onSave: (summary: VatWorkbookSummary) => Promise<void>
}) {
  const [fields, setFields] = useState(draft.summary)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  function change(field: keyof VatWorkbookSummary, value: string) {
    setFields((previous) => ({ ...previous, [field]: value }))
  }

  async function save() {
    if (saving) return
    if (!fields.taxpayer.trim()) {
      setError('请填写纳税人名称。')
      return
    }
    if (dateValues(fields.period_start)[0] !== fields.period_start ||
        dateValues(fields.period_end)[0] !== fields.period_end ||
        fields.period_start > fields.period_end) {
      setError('请填写有效的税款所属期起止日期。')
      return
    }
    setSaving(true)
    setError('')
    try {
      await onSave({ ...fields, taxpayer: fields.taxpayer.trim() })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '导入失败，请重试。')
      setSaving(false)
    }
  }

  return (
    <Modal open title="导入增值税累计申报表" okText="确认导入" cancelText="取消"
      confirmLoading={saving} closable={!saving} mask={{ closable: !saving }}
      cancelButtonProps={{ disabled: saving }} onCancel={() => { if (!saving) onCancel() }}
      onOk={() => void save()}>
      <p>{draft.file.name}</p>
      <p>识别到 {fields.sheet_names.length} 张工作表，本期应补（退）税费合计 {fields.payable_amount?.toFixed(2) ?? '—'}。</p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
        <label style={{ gridColumn: '1 / -1' }}>
          纳税人名称 <Input value={fields.taxpayer} onChange={(e) => change('taxpayer', e.target.value)} />
        </label>
        <label>税款所属期起 <QueryDatePicker value={fields.period_start ? dayjs(fields.period_start) : null} onChange={(date) => change('period_start', date?.format('YYYY-MM-DD') ?? '')} /></label>
        <label>税款所属期止 <QueryDatePicker value={fields.period_end ? dayjs(fields.period_end) : null} onChange={(date) => change('period_end', date?.format('YYYY-MM-DD') ?? '')} /></label>
        <label>申报日期（选填） <QueryDatePicker value={fields.filed_on ? dayjs(fields.filed_on) : null} onChange={(date) => change('filed_on', date?.format('YYYY-MM-DD') ?? '')} /></label>
        <label>更正类型（选填） <Input value={fields.correction_type} maxLength={40} onChange={(e) => change('correction_type', e.target.value)} /></label>
        <label>申报属性（选填） <Input value={fields.filing_attribute} maxLength={40} onChange={(e) => change('filing_attribute', e.target.value)} /></label>
      </div>
      {error && <Alert type="error" showIcon title={error} />}
    </Modal>
  )
}
