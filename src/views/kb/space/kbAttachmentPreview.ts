export async function createAttachmentPreview(blob: Blob) {
  const pdf = blob.type.split(';', 1)[0].toLowerCase() === 'application/pdf'
  if (pdf && !(await blob.slice(0, 5).text()).startsWith('%PDF-')) {
    throw new Error('文件内容不是有效的 PDF')
  }
  return { url: URL.createObjectURL(blob), pdf }
}
