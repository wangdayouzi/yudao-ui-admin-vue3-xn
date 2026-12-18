import dayjs from 'dayjs'
import download from '@/utils/download'
import { ref } from 'vue'
import { ElMessage } from 'element-plus'

type Value = string | number | null | undefined
export type Report = {
  sheets?: Report[]
  title: string
  columns: string[]
  rows: Value[][]
}

// Interpret local calendar values as Excel wall-clock time, independent of browser time zone.
function cellValue(value: Value, format: string) {
  if (
    !format ||
    typeof value !== 'string' ||
    !/^\d{4}-\d\d-\d\d([T ]\d\d:\d\d(:\d\d(\.\d+)?)?)?$/.test(value)
  )
    return value ?? null
  const date = new Date(value.replace(' ', 'T') + (value.length === 10 ? 'T00:00:00' : '') + 'Z')
  return Number.isNaN(date.getTime()) ? value : date
}
export async function buildExcel(report: Report) {
  const { default: ExcelJS } = await import('exceljs')
  const book = new ExcelJS.Workbook()
  for (const { title, columns, rows } of [report, ...(report.sheets || [])]) {
    const sheet = book.addWorksheet(title, { views: [{ state: 'frozen', ySplit: 1, xSplit: 1 }] })
    const formats = columns.map((name) =>
      /^(启用日期|供应商维保开始日期|供应商维保到期日期|上次完成|下次到期|登记日期|完成日期|最近到期|统计开始日|统计结束日)$/.test(
        name
      )
        ? 'yyyy-mm-dd'
        : /^(计划开始|计划结束|提前释放|开始时间|结束时间)$/.test(name)
          ? 'yyyy-mm-dd hh:mm'
          : name === '计划占用率'
            ? '0.0%'
            : ''
    )
    sheet.columns = columns.map((header, i) => ({
      header,
      width: /供应商维保|备注|附件|报告|原因|序列号/.test(header)
        ? 36
        : /名称|型号|厂商|项目号|临床方案|仪器编号/.test(header)
          ? 25
          : formats[i]?.includes('hh')
            ? 22
            : 17,
      style: {
        numFmt: formats[i] || 'General',
        alignment: { vertical: 'middle' as const, wrapText: true }
      }
    }))
    const head = sheet.getRow(1)
    head.height = 24
    head.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF244C71' } }
      cell.alignment = { vertical: 'middle', horizontal: 'center' }
    })
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: rows.length + 1, column: columns.length }
    }
    for (const row of rows) {
      // Plain strings stay literal, including equipment codes with leading zeros and formula-like notes.
      sheet.addRow(row.map((v, i) => cellValue(v, formats[i])))
    }
  }
  return book.xlsx.writeBuffer()
}
export function useExcelExport() {
  const exporting = ref(false)
  async function exportExcel(report: Report) {
    if (exporting.value || !report.rows.length) return
    exporting.value = true
    try {
      const bytes = await buildExcel(report)
      download.file(
        new Blob([bytes]),
        report.title + '_' + dayjs().format('YYYYMMDD_HHmmss') + '.xlsx',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      )
    } catch (error) {
      console.error(error)
      ElMessage.error('Excel 导出失败，请重试')
    } finally {
      exporting.value = false
    }
  }
  return { exporting, exportExcel }
}
