import dayjs from 'dayjs'
import { QueryDatePicker } from '../components/QueryDatePicker'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Alert, Button, Empty, message, Modal, Pagination, Spin, Table } from 'antd'
import type { TableColumnsType } from 'antd'
import { Link, Navigate, Route, Routes, useParams, useSearchParams } from 'react-router-dom'
import type { WorkBook } from 'xlsx'
import { VatCumulativeSheet } from '../components/VatCumulativeSheet'
import { VatInteractionHandle } from '../components/VatInteractionHandle'
import { VAT_CUMULATIVE_IMPORTED, VAT_CUMULATIVE_LABEL, VAT_CUMULATIVE_PATH, VAT_CUMULATIVE_QUERY, VAT_CUMULATIVE_REPORT } from '../constants/vatCumulative'
import { deleteVatReport, getOriginalVatWorkbook, getVatReport, queryVatReports, VAT_REPORTS_PER_PAGE, type VatReport } from '../lib/vatCumulativeStorage'
import { dateValues, readVatWorkbook } from '../lib/vatCumulativeWorkbook'
import './VatCumulativeRoutes.css'

function Breadcrumb({ back, detail = false }: { back: string; detail?: boolean }) {
  return (
    <div className="vat-cum-crumb">
      <nav aria-label="面包屑">
        <Link className="vat-cum-return" to={back}>← 返回</Link>
        <Link to="/">首页</Link><span>›</span>
        <span>{VAT_CUMULATIVE_LABEL}{detail ? '详情' : ''}</span>
      </nav>
    </div>
  )
}

function currency(value: number | null) {
  return value == null ? '—' : Number(value).toFixed(2)
}

function DateFilter({ start, end, onSubmit, onReset }: {
  start: string
  end: string
  onSubmit: (start: string, end: string) => void
  onReset: () => void
}) {
  const [from, setFrom] = useState(start)
  const [through, setThrough] = useState(end)
  const [error, setError] = useState('')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!from || !through || dateValues(from)[0] !== from || dateValues(through)[0] !== through || from > through) {
      setError('请填写有效的税款所属期起止日期。')
      return
    }
    setError('')
    onSubmit(from, through)
  }

  return (
    <>
      <form className="vat-cum-date-filter" onSubmit={submit}>
        <label><span><i aria-hidden="true">*</i> 税款所属期起</span>
          <QueryDatePicker value={from ? dayjs(from) : null} aria-label="税款所属期起" aria-required="true" onChange={(date) => setFrom(date?.format('YYYY-MM-DD') ?? '')} />
        </label>
        <label><span><i aria-hidden="true">*</i> 税款所属期止</span>
          <QueryDatePicker value={through ? dayjs(through) : null} aria-label="税款所属期止" aria-required="true" onChange={(date) => setThrough(date?.format('YYYY-MM-DD') ?? '')} />
        </label>
        <div className="vat-cum-query-actions">
          <Button htmlType="button" onClick={() => { setFrom(''); setThrough(''); setError(''); onReset() }}>重置</Button>
          <Button type="primary" htmlType="submit">查询</Button>
        </div>
      </form>
      {error && <Alert type="error" title={error} showIcon />}
    </>
  )
}

function VatCumulativeQuery() {
  const [params, setParams] = useSearchParams()
  const start = params.get('start') ?? ''
  const end = params.get('end') ?? ''
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1)
  const [request, setRequest] = useState(0)
  const deleteDialogs = useRef(new Set<string>())
  const [messageApi, messageContext] = message.useMessage()
  const [modalApi, modalContext] = Modal.useModal()
  const queryValid = Boolean(start && end && dateValues(start)[0] === start && dateValues(end)[0] === end && start <= end)
  const key = [start, end, page, request].join('/')
  const [result, setResult] = useState<{ key: string; rows: VatReport[]; count: number; error?: string }>()
  const data = result?.key === key && queryValid ? result : undefined

  useEffect(() => {
    const refresh = () => setRequest((value) => value + 1)
    window.addEventListener(VAT_CUMULATIVE_IMPORTED, refresh)
    return () => window.removeEventListener(VAT_CUMULATIVE_IMPORTED, refresh)
  }, [])

  useEffect(() => {
    if (!queryValid) return
    let active = true
    void queryVatReports(start, end, page).then(
      (value) => { if (active) setResult({ key, ...value }) },
      (error: unknown) => {
        if (active) setResult({ key, rows: [], count: 0, error: error instanceof Error ? error.message : '查询失败' })
      },
    )
    return () => { active = false }
  }, [queryValid, start, end, page, key])

  function handleDeleteRecord(report: VatReport) {
    if (deleteDialogs.current.has(report.id)) return
    deleteDialogs.current.add(report.id)
    modalApi.confirm({
      title: '确认删除这条累计申报表？',
      content: `将删除本条记录及原 Excel，删除后可重新导入。当前文件：${report.file_name}（${report.period_start} 至 ${report.period_end}）`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      afterClose: () => { deleteDialogs.current.delete(report.id) },
      async onOk() {
        try {
          const { cleanupError } = await deleteVatReport(report)
          if (cleanupError) messageApi.warning('记录已删除，但原 Excel 清理失败：' + cleanupError)
          else messageApi.success('已删除')
          if (data?.rows.length === 1 && page > 1) {
            const next = new URLSearchParams(params)
            next.set('page', String(page - 1))
            setParams(next)
          }
          setRequest((value) => value + 1)
        } catch (error) {
          messageApi.error(error instanceof Error ? error.message : '删除失败，请重试。')
          throw error
        }
      },
    })
  }

  const columns: TableColumnsType<VatReport> = [
    { title: '序号', key: 'index', width: 64, align: 'center', render: (_, report, index) => (
      <button type="button" className="etax-q-void-delete-trigger" title="双击删除该条累计申报表"
        onDoubleClick={() => handleDeleteRecord(report)}>
        {(page - 1) * VAT_REPORTS_PER_PAGE + index + 1}
      </button>
    ) },
    { title: '申报表种类', key: 'report', render: (_, report) => (
      <Link to={VAT_CUMULATIVE_PATH + '/record/' + report.id + '?' + params.toString()}>{VAT_CUMULATIVE_REPORT}</Link>
    ) },
    { title: '申报日期', dataIndex: 'filed_on', render: (value) => value ?? '—' },
    { title: '税款所属期起', dataIndex: 'period_start' },
    { title: '税款所属期止', dataIndex: 'period_end' },
    { title: '更正类型', dataIndex: 'correction_type', render: (value) => value ?? '—' },
    { title: '申报属性', dataIndex: 'filing_attribute', render: (value) => value ?? '—' },
    { title: '本期应补（退）税额', dataIndex: 'payable_amount', align: 'right', render: currency },
    { title: '本属期应补（退）税额小计', key: 'subtotal', align: 'right', render: (_, report) => currency(report.payable_amount) },
  ]

  return (
    <div className="vat-cum-page vat-cum-query">
      {messageContext}{modalContext}
      <Breadcrumb back="/" />
      <Alert className="vat-cum-notice" type="info" showIcon title="申报数据存在延时，若无法查询到申报数据，请稍后再试。" />
      <section className="vat-cum-query-card" aria-label={VAT_CUMULATIVE_LABEL}>
        <DateFilter key={start + end} start={start} end={end} onReset={() => setParams({})}
          onSubmit={(from, through) => { setParams({ start: from, end: through }); setRequest((value) => value + 1) }} />
        {data?.error && <Alert type="error" showIcon title={'查询失败：' + data.error} />}
        <Table size="middle" rowKey="id" columns={columns} dataSource={data?.rows ?? []} loading={queryValid && !data}
          pagination={false} locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无数据" /> }} />
        {!!data?.count && (
          <div className="vat-cum-pagination">
            <span>共 {data.count} 条</span>
            <Pagination size="small" current={page} total={data.count} pageSize={VAT_REPORTS_PER_PAGE}
              showSizeChanger={false} showQuickJumper
              onChange={(next) => setParams({ start, end, page: String(next) })} />
          </div>
        )}
      </section>
    </div>
  )
}

const sheetSubtitles: Record<string, string> = {
  主表: '增值税及附加税费申报表主表',
  '附列资料（一）': '本期销售情况明细表',
  '附列资料（一）附1-一般项目': '未开具发票销售情况明细',
  '附列资料（二）': '本期进项情况明细表',
  '附列资料（三）': '附加税费情况表',
  增值税减免税申报明细表: '增值税减免税申报明细表',
}

function isChildSheet(name: string, names: string[]) {
  return names.some((parent) => parent !== name && name.startsWith(parent) && /^附/.test(name.slice(parent.length).trim()))
}

function VatCumulativeDetail({ id }: { id: string }) {
  const [params, setParams] = useSearchParams()
  const [record, setRecord] = useState<{ report: VatReport; workbook: WorkBook; original: Blob }>()
  const [error, setError] = useState('')
  const [collapsed, setCollapsed] = useState(false)
  const [listOpen, setListOpen] = useState(true)

  const backParams = new URLSearchParams(params)
  backParams.delete('sheet')
  const back = VAT_CUMULATIVE_QUERY + (backParams.toString() ? '?' + backParams.toString() : '')

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const report = await getVatReport(id)
        const original = await getOriginalVatWorkbook(report)
        if (!active) return
        const workbook = readVatWorkbook(await original.arrayBuffer())
        if (!workbook.SheetNames.length) throw new Error('没有可预览的工作表。')
        if (active) setRecord({ report, workbook, original })
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : '申报表读取失败。')
      }
    }
    void load()
    return () => { active = false }
  }, [id])

  function download() {
    if (!record) return
    const url = URL.createObjectURL(record.original)
    const link = document.createElement('a')
    link.href = url
    link.download = record.report.file_name
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const names = record?.workbook.SheetNames ?? []
  const requestedSheet = params.get('sheet')
  const selected = requestedSheet && names.includes(requestedSheet)
    ? requestedSheet : (names.find((name) => name === '主表') ?? names[0])
  const sheet = record?.workbook.Sheets[selected]

  return (
    <div className="vat-cum-page vat-cum-detail">
      <Breadcrumb detail back={back} />
      <div className={'vat-cum-workbench' + (collapsed ? ' vat-cum-workbench--collapsed' : '')}>
        <aside className="vat-cum-sidebar" aria-label="报表列表">
          <button type="button" aria-expanded={!collapsed} aria-label={collapsed ? '展开报表列表' : '收起报表列表'}
            className="vat-cum-sidebar-heading" onClick={() => setCollapsed((value) => !value)}>
            {!collapsed && <span>报表列表</span>}<span aria-hidden>☰</span>
          </button>
          {!collapsed && (
            <nav aria-label="工作表">
              <button type="button" className="vat-cum-sidebar-group" aria-expanded={listOpen}
                onClick={() => setListOpen((value) => !value)}>增值税及附加税费申报 <span aria-hidden>{listOpen ? '⌃' : '⌄'}</span></button>
              {listOpen && names.map((name) => (
                <button type="button" className={'vat-cum-sheet-link' + (isChildSheet(name, names) ? ' vat-cum-sheet-link--child' : '')} key={name} title={name}
                  aria-current={name === selected ? 'true' : undefined}
                  onClick={() => setParams((previous) => {
                    const next = new URLSearchParams(previous)
                    next.set('sheet', name)
                    return next
                  }, { replace: true })}>
                  <strong>
                    {!isChildSheet(name, names) && name !== '增值税减免税申报明细表' && <span className="vat-cum-sheet-required" aria-hidden="true">*</span>}
                    {name}
                  </strong>
                  {sheetSubtitles[name] && <small>{sheetSubtitles[name]}</small>}
                </button>
              ))}
            </nav>
          )}
        </aside>
        <div className="vat-cum-preview">
          <div className="vat-cum-preview-toolbar">
            <Button size="small" disabled={!record} onClick={download}>导出报表</Button>
          </div>
          <div className="vat-cum-preview-scroll" key={selected}>
            {error ? <Alert type="error" showIcon title={'申报表读取失败：' + error} /> :
              !record ? <p className="vat-cum-status"><Spin size="small" /> 正在加载申报表…</p> :
              sheet ? <VatCumulativeSheet key={selected} name={selected} sheet={sheet} /> :
              <p className="vat-cum-status">这张工作表暂无数据。</p>}
          </div>
        </div>
      </div>
    </div>
  )
}

function VatCumulativeDetailRoute() {
  const { id } = useParams()
  return id ? <VatCumulativeDetail key={id} id={id} /> : <Navigate to={VAT_CUMULATIVE_QUERY} replace />
}

export default function VatCumulativeRoutes() {
  useEffect(() => {
    const root = document.getElementById('root')
    root?.classList.add('vat-cum-responsive-root')
    return () => root?.classList.remove('vat-cum-responsive-root')
  }, [])
  return (
    <Routes>
      <Route path="query" element={<><VatCumulativeQuery /><VatInteractionHandle detail={false} /></>} />
      <Route path="record/:id" element={<><VatCumulativeDetailRoute /><VatInteractionHandle detail /></>} />
      <Route path="*" element={<Navigate to={VAT_CUMULATIVE_QUERY} replace />} />
    </Routes>
  )
}
