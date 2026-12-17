import axios from 'axios'
import apiClient from '@/api/client'
import { config } from '@/config'
import type { Conversation, Message } from '@/types/api'

export type EnhancePromptMode = 'improve' | 'concise' | 'professional' | 'detailed'

interface VisionResponse {
  success: boolean
  data?: { answer: string; memorySaved?: number }
}

export type UploadProgressHandler = (percent: number) => void

const STREAM_INACTIVITY_TIMEOUT_MS = 90_000

export function getChatErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string } | undefined
    if (data?.message) return data.message
    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
      return 'The request timed out. Please check your connection and try again.'
    }
    if (!error.response) {
      return 'Unable to reach the server. Check your connection and try again.'
    }
    return `Request failed (${error.response.status}). Please try again.`
  }
  if (error instanceof DOMException && error.name === 'AbortError') {
    return 'Request cancelled.'
  }
  if (error instanceof Error && error.message) return error.message
  return 'Something went wrong. Please try again.'
}

function parseHttpError(status: number, body: string): string {
  try {
    const parsed = JSON.parse(body) as { message?: string }
    if (parsed?.message) return parsed.message
  } catch {
    // fall through to a status-based message
  }
  if (status === 401 || status === 403) return 'Your session expired. Please sign in again.'
  if (status === 404) return 'This conversation could not be found.'
  if (status === 413) return 'That file is too large to upload.'
  if (status === 429) return 'Too many requests. Please wait a moment and try again.'
  if (status >= 500) return 'The server could not process the request. Please try again.'
  return `Request failed (${status}). Please try again.`
}

function progressHandler(onProgress?: UploadProgressHandler) {
  if (!onProgress) return undefined
  return (event: { loaded: number; total?: number }) => {
    if (!event.total) return
    onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)))
  }
}

export const chatService = {
  async getConversations(limit?: number, offset?: number) {
    const params = new URLSearchParams()
    if (limit !== undefined) params.set('limit', String(limit))
    if (offset !== undefined) params.set('offset', String(offset))
    const query = params.toString() ? `?${params.toString()}` : ''
    const res = await apiClient.get<{ success: boolean; data: Conversation[]; total: number; hasMore: boolean }>(`/chat/conversations${query}`)
    return res.data
  },
  async createConversation(data?: { title?: string }) {
    const res = await apiClient.post<{ success: boolean; data: { conversation: Conversation } }>('/chat/conversations', data || {})
    return res.data
  },
  async deleteConversation(id: string) {
    await apiClient.delete(`/chat/conversations/${id}`)
  },
  async deleteAllConversations() {
    const res = await apiClient.delete<{ success: boolean; message: string; deleted: number }>('/chat/conversations')
    return res.data
  },
  async updateConversation(id: string, data: { title?: string; settings?: Record<string, unknown> }) {
    const res = await apiClient.patch<{ success: boolean; data: Conversation }>(`/chat/conversations/${id}`, data)
    return res.data
  },
  async getMessages(conversationId: string) {
    const res = await apiClient.get<{ success: boolean; data: Message[] }>(`/chat/message?conversationId=${conversationId}`)
    return res.data
  },
  async enhancePrompt(prompt: string, mode: EnhancePromptMode) {
    const res = await apiClient.post<{ success: boolean; data: { enhanced: string } }>('/chat/enhance', { prompt, mode })
    return res.data
  },
  async visionChat(
    data: { message: string; conversationId: string; image: File },
    signal?: AbortSignal,
    onProgress?: UploadProgressHandler,
  ) {
    const form = new FormData()
    form.append('image', data.image, data.image.name)
    form.append('message', data.message)
    form.append('conversationId', data.conversationId)
    const res = await apiClient.post<VisionResponse>('/chat/vision', form, {
      timeout: config.uploads.imageTimeout,
      signal,
      onUploadProgress: progressHandler(onProgress),
    })
    return res.data
  },
  async streamChat(
    data: { message: string; conversationId: string; tools?: { webSearch: boolean }; model?: string },
    onChunk: (chunk: string) => void,
    onMemory?: (saved: number) => void,
    onSources?: (sources: { title: string; url: string; description?: string }[]) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    const token = localStorage.getItem(config.auth.tokenKey)
    const controller = new AbortController()
    let timedOut = false
    let timeoutId: ReturnType<typeof setTimeout> | null = null
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null

    const abortFromCaller = () => controller.abort()
    if (signal?.aborted) controller.abort()
    else signal?.addEventListener('abort', abortFromCaller, { once: true })

    const armInactivityTimeout = () => {
      if (timeoutId) clearTimeout(timeoutId)
      timeoutId = setTimeout(() => {
        timedOut = true
        controller.abort()
      }, STREAM_INACTIVITY_TIMEOUT_MS)
    }
    armInactivityTimeout()

    try {
      const response = await fetch(`${config.api.baseUrl}/chat/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(data),
        signal: controller.signal,
      })

      if (!response.ok) {
        const body = await response.text().catch(() => '')
        throw new Error(parseHttpError(response.status, body))
      }
      if (!response.body) {
        throw new Error('The server returned an empty response. Please try again.')
      }

      reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let sawDone = false
      let receivedContent = false

      const consumeLine = (line: string): boolean => {
        if (!line.startsWith('data:')) return false
        const payload = line.slice(5).trim()
        if (!payload) return false

        if (payload === '[DONE]') {
          sawDone = true
          return true
        }

        let parsed: {
          type?: string
          content?: string
          sources?: { title: string; url: string; description?: string }[]
          saved?: number
          error?: string
        }
        try {
          parsed = JSON.parse(payload)
        } catch {
          // Ignore malformed keep-alive or partial events.
          return false
        }

        if (parsed.type === 'error' || parsed.error) {
          throw new Error(parsed.error || 'The AI provider could not complete this request.')
        }
        if (parsed.type === 'sources') {
          if (onSources && parsed.sources) onSources(parsed.sources)
          return false
        }
        if (parsed.type === 'brain') {
          if (onMemory && typeof parsed.saved === 'number' && parsed.saved > 0) onMemory(parsed.saved)
          return false
        }
        if (parsed.type === 'done') {
          sawDone = true
          return true
        }
        if (parsed.content) {
          receivedContent = true
          onChunk(parsed.content)
        }
        return false
      }

      readLoop: while (true) {
        const { done, value } = await reader.read()
        if (done) break
        armInactivityTimeout()

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split(/\r?\n/)
        buffer = lines.pop() || ''

        for (const line of lines) {
          if (consumeLine(line)) break readLoop
        }
      }

      // Process a trailing event that arrived without a final newline.
      if (buffer) consumeLine(buffer)

      if (!receivedContent) {
        throw new Error('The AI returned an empty response. Please try again.')
      }
      if (!sawDone) {
        throw new Error('The response stream ended unexpectedly. Please try again.')
      }
    } catch (error) {
      if (timedOut) {
        throw new Error('The response timed out. Please try again.', { cause: error })
      }
      throw error
    } finally {
      if (timeoutId) clearTimeout(timeoutId)
      signal?.removeEventListener('abort', abortFromCaller)
      // Release the connection if we stopped reading early (error event,
      // caller abort, or a watchdog timeout).
      void reader?.cancel().catch(() => {})
    }
  },
}
