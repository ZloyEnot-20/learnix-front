import * as XLSX from "xlsx"

export type ExcelColumn<T> = {
  key: keyof T | string
  header: string
  value?: (row: T) => string | number | null | undefined
}

/** Build a workbook from rows and trigger a browser download as `.xlsx`. */
export function downloadExcel<T>(options: {
  filename: string
  sheetName?: string
  columns: ExcelColumn<T>[]
  rows: T[]
}) {
  const { filename, sheetName = "Sheet1", columns, rows } = options
  const data = rows.map((row) => {
    const out: Record<string, string | number> = {}
    for (const col of columns) {
      const raw = col.value
        ? col.value(row)
        : ((row as Record<string, unknown>)[String(col.key)] as
            | string
            | number
            | null
            | undefined)
      out[col.header] = raw == null ? "" : raw
    }
    return out
  })

  const worksheet = XLSX.utils.json_to_sheet(data)
  const colWidths = columns.map((col) => {
    const headerLen = col.header.length
    const maxCell = data.reduce((max, row) => {
      const cell = String(row[col.header] ?? "")
      return Math.max(max, cell.length)
    }, 0)
    return { wch: Math.min(48, Math.max(10, headerLen, maxCell + 2)) }
  })
  worksheet["!cols"] = colWidths

  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31))
  XLSX.writeFile(workbook, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`)
}
