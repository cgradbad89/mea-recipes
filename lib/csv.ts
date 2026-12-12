/** Write literal spreadsheet cells, including user-authored recipe titles. */
export function serializeCsv(rows: readonly (readonly string[])[]): string {
  return rows.map(row => row.map(value => {
    const literal = /^[=+@\-\t\r]/.test(value) ? "'" + value : value
    return '"' + literal.replaceAll('"', '""') + '"'
  }).join(',')).join('\r\n')
}
