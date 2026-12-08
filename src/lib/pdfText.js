// Extrai o texto de um PDF no navegador, linha por linha (o arquivo não sai do computador).
export async function pdfLines(file) {
  const pdfjs = await import('pdfjs-dist')
  const { default: workerSrc } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const lines = []
  for (let number = 1; number <= doc.numPages; number += 1) {
    const page = await doc.getPage(number)
    const content = await page.getTextContent()
    const rows = new Map()
    for (const item of content.items) {
      if (!item.str?.trim()) continue
      const y = Math.round(item.transform[5] / 2) * 2
      if (!rows.has(y)) rows.set(y, [])
      rows.get(y).push(item)
    }
    for (const y of [...rows.keys()].sort((a, b) => b - a)) {
      let text = ''
      let end = null
      for (const item of rows.get(y).sort((a, b) => a.transform[4] - b.transform[4])) {
        const x = item.transform[4]
        text += end == null ? '' : x - end > 12 ? '    ' : ' '
        text += item.str.trim()
        end = x + (item.width || 0)
      }
      lines.push(text)
    }
  }
  return lines
}
