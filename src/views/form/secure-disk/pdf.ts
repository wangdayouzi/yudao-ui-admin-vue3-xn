import download from '@/utils/download'
import { diskApi } from '@/api/form/secureDisk'

export async function downloadPdf(id: number, issuedView: boolean, formNo?: string | null) {
  const pdf = await diskApi.pdf(id, issuedView)
  download.pdf(pdf, (formNo || `安全盘申请-${id}`) + '.pdf')
}

export async function openPrintPreview(
  id: number,
  issuedView: boolean,
  preview = window.open('', '_blank')
) {
  if (!preview) return false
  preview.opener = null
  try {
    const pdf = await diskApi.pdf(id, issuedView)
    if (preview.closed) return false
    const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }))
    preview.location.replace(url)
    const timer = window.setInterval(() => {
      if (preview.closed) {
        URL.revokeObjectURL(url)
        window.clearInterval(timer)
      }
    }, 3000)
    return true
  } catch (error) {
    preview.close()
    throw error
  }
}
