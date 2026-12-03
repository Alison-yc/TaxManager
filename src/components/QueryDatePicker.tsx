import { ConfigProvider, DatePicker, type DatePickerProps } from 'antd'
import type { Dayjs } from 'dayjs'
import zhCN from 'antd/locale/zh_CN'
import 'dayjs/locale/zh-cn'

/** Shared calendar for query filters and import metadata. Keep Form's Dayjs contract. */
export function QueryDatePicker(props: DatePickerProps<Dayjs, false>) {
  return <ConfigProvider locale={zhCN} theme={{ token: {
    colorPrimary: '#1976ff', borderRadius: 4, controlHeight: 34, zIndexPopupBase: 3000,
  } }}>
    <DatePicker style={{ width: '100%' }} allowClear format="YYYY-MM-DD" placeholder="请选择"
      placement="bottomLeft" popupAlign={{ overflow: { adjustY: false } }}
      getPopupContainer={(trigger) => {
        const page = trigger.closest('.etax-query-page, .ant-modal-content, .vat-cum-query-card')
        return page instanceof HTMLElement ? page : document.body
      }} {...props} />
  </ConfigProvider>
}
