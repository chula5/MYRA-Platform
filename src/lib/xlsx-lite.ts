// A SMALL EXCEL WRITER — sheets of plain rows in, a real .xlsx out.
//
// The JOURNEY's download needs several named sheets, which a CSV cannot hold,
// and nothing more: no styles, no formulas. An .xlsx is a zip of a few XML
// files, and the zip library is already here, so this writes them directly
// rather than adding a spreadsheet dependency for one button.
//
// Runs in the browser (it is called from a click), loading the zip code only
// when she asks for the file.

export interface XlsxSheet { name: string; rows: (string | number | null | undefined)[][] }

const esc = (s: string) => s
  // Characters XML 1.0 cannot carry at all.
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** A1, B1 … AA1: the column letters Excel expects on every cell. */
function column(n: number): string {
  let out = ''
  for (let i = n + 1; i > 0; i = Math.floor((i - 1) / 26)) out = String.fromCharCode(65 + ((i - 1) % 26)) + out
  return out
}

function sheetXml(rows: XlsxSheet['rows']): string {
  const body = rows.map((row, r) => {
    const cells = row.map((v, c) => {
      if (v === null || v === undefined || v === '') return ''
      const ref = `${column(c)}${r + 1}`
      if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"><v>${v}</v></c>`
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(String(v))}</t></is></c>`
    }).join('')
    return `<row r="${r + 1}">${cells}</row>`
  }).join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`
}

/** Excel refuses these in a tab name, and anything past 31 characters. */
const tabName = (name: string, i: number) => (name.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || `Sheet ${i + 1}`)

export async function xlsxBlob(sheets: XlsxSheet[]): Promise<Blob> {
  const { BlobWriter, TextReader, ZipWriter } = await import('@zip.js/zip.js')
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  const zip = new ZipWriter(new BlobWriter(type))
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  const add = (name: string, text: string) => zip.add(name, new TextReader(text))

  await add('[Content_Types].xml', `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`)
  await add('_rels/.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`)
  await add('xl/workbook.xml', `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(tabName(s.name, i))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`)
  await add('xl/_rels/workbook.xml.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`)
  for (let i = 0; i < sheets.length; i++) await add(`xl/worksheets/sheet${i + 1}.xml`, sheetXml(sheets[i].rows))
  return zip.close()
}
