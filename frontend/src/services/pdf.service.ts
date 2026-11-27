import apiClient from '@/api/client'
import { config } from '@/config'
import type { PdfUploadResponse, PdfChatResponse } from '@/types/api'
import type { UploadProgressHandler } from './chat.service'

function getPdfFileUrl(documentId: string): string {
  return `${apiClient.defaults.baseURL || ''}/pdf/${documentId}/file`
}

export const pdfService = {
  async uploadPdf(
    file: File,
    conversationId?: string,
    message?: string,
    signal?: AbortSignal,
    onProgress?: UploadProgressHandler,
  ) {
    const form = new FormData()
    form.append('file', file, file.name)
    if (conversationId) form.append('conversationId', conversationId)
    if (message) form.append('message', message)
    const res = await apiClient.post<{ success: boolean; data: PdfUploadResponse }>('/pdf/upload', form, {
      timeout: config.uploads.pdfTimeout,
      signal,
      onUploadProgress: onProgress
        ? (event) => {
            if (!event.total) return
            onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)))
          }
        : undefined,
    })
    return res.data
  },
  async chat(data: { message: string; documentId: string }, signal?: AbortSignal) {
    const res = await apiClient.post<{ success: boolean; data: PdfChatResponse }>('/pdf/chat', data, { signal })
    return res.data
  },
  getPdfFileUrl,
}
