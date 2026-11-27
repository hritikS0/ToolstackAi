import { useState, useRef, useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query'
import { chatService, getChatErrorMessage } from '@/services/chat.service'
import { Button } from '@/components/ui/button'
import { Composer } from '@/components/chat/composer'
import { MessageBlock } from '@/components/chat/message-block'
import { useToast } from '@/components/ui/toast'
import { formatRelativeTime, cn } from '@/lib/utils'
import { MessageSquare, Plus, Loader2, AlertTriangle, BrainCircuit, Bug, Code, Lightbulb, Sparkles, Globe, KeyRound, Settings, ArrowRight, FileText, X, ExternalLink } from 'lucide-react'
import type { Message, Conversation } from '@/types/api'
import { motion } from 'framer-motion'
import { keysService } from '@/services/keys.service'
import { pdfService } from '@/services/pdf.service'
import apiClient from '@/api/client'
import { config } from '@/config'

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const AUTO_SCROLL_THRESHOLD_PX = 120
const STREAM_RENDER_INTERVAL_MS = 32



const STARTERS = [
  {
    icon: Bug,
    title: 'Analyze & Debug Code',
    description: 'Find bugs, logical errors, or clean up messy code snippets.',
    prompt: 'Can you analyze this code and identify any potential bugs or performance bottlenecks?\n\n```\n// Paste your code here\n```'
  },
  {
    icon: Code,
    title: 'Generate Functions',
    description: 'Write boilerplate, helpers, or specific logic in any language.',
    prompt: 'Write a helper function to do the following:\n- '
  },
  {
    icon: Lightbulb,
    title: 'Explain Complex Logic',
    description: 'Understand deep code flows, patterns, or architecture.',
    prompt: 'Can you explain how this concept works in detail with examples?\n- '
  },
  {
    icon: Sparkles,
    title: 'Optimize Performance',
    description: 'Refactor algorithms or database queries to run faster.',
    prompt: 'How can I optimize the performance of this code/query?\n\n'
  }
]

export function ChatPage({ conversationId }: { conversationId?: string } = {}) {
  const { id: paramId } = useParams()
  const id = conversationId ?? paramId
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const fileRef = useRef<HTMLInputElement>(null)
  const pdfFileRef = useRef<HTMLInputElement>(null)
  const [input, setInput] = useState('')
  const [streamingContent, setStreamingContent] = useState('')
  const [isStreaming, setIsStreaming] = useState(false)
  const [isSending, setIsSending] = useState(false)
  const [optimisticUserMsg, setOptimisticUserMsg] = useState<string | null>(null)
  const [optimisticImagePreview, setOptimisticImagePreview] = useState<string | null>(null)
  const [streamError, setStreamError] = useState<string | null>(null)
  const [uploadState, setUploadState] = useState<{ progress: number; label: string } | null>(null)
  const [showPdfViewer, setShowPdfViewer] = useState(false)
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null)
  const [attachedImage, setAttachedImage] = useState<{ file: File; preview: string } | null>(null)
  const [attachedPdf, setAttachedPdf] = useState<{ file: File; name: string; size: string } | null>(null)
  const [optimisticPdf, setOptimisticPdf] = useState<{ name: string } | null>(null)
  const [brainNoti, setBrainNoti] = useState<string | null>(null)
  const brainNotiTimer = useRef<ReturnType<typeof setTimeout>>(null)
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const autoScrollRef = useRef(true)
  const contentRef = useRef('')
  const targetContentRef = useRef('')
  const displayedLengthRef = useRef(0)
  const smoothLoopActiveRef = useRef(false)
  const rafRef = useRef<number | null>(null)
  const scrollRafRef = useRef<number | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const objectUrlsRef = useRef<Set<string>>(new Set())
  const isMountedRef = useRef(true)
  const skipIdResetRef = useRef<string | null>(null)

  const [isThinking, setIsThinking] = useState(false)
  const [thinkingMessage, setThinkingMessage] = useState('')
  const thinkingRef = useRef({
    active: false,
    timerId: null as ReturnType<typeof setTimeout> | null,
  })
  const thinkingMsgInterval = useRef<ReturnType<typeof setTimeout> | null>(null)
  const prevIdRef = useRef(id)
  const [sendBaseline, setSendBaseline] = useState<number | null>(null)
  const isSendingRef = useRef(false)
  const activeConvIdRef = useRef(id)

  const [streamingSources, setStreamingSources] = useState<{ title: string; url: string; description?: string }[] | null>(null)

  const toggleSearchMutation = useMutation({
    mutationFn: async ({ id, settings }: { id: string; settings: Record<string, unknown> }) => {
      return chatService.updateConversation(id, { settings })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
    }
  })

  const { data: conversations = [] } = useQuery({
    queryKey: ['conversations'],
    queryFn: async () => (await chatService.getConversations(100, 0)).data || [],
  })

  const { data: messages = [], isLoading } = useQuery({
    queryKey: ['messages', id],
    queryFn: async () => {
      if (!id) return []
      const res = await chatService.getMessages(id)
      return (res.data || []) as Message[]
    },
    enabled: !!id,
  })

  const { data: keysStatus } = useQuery({
    queryKey: ['keysStatus'],
    queryFn: async () => {
      try {
        return (await keysService.getKeysStatus()).data
      } catch {
        return { hasKeys: false }
      }
    },
  })

  const scrollToBottom = useCallback((force = false) => {
    if (!force && !autoScrollRef.current) return
    if (scrollRafRef.current !== null) return
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null
      const el = scrollContainerRef.current
      if (el) el.scrollTop = el.scrollHeight
    })
  }, [])

  const handleMessageScroll = useCallback(() => {
    const el = scrollContainerRef.current
    if (!el) return
    autoScrollRef.current =
      el.scrollHeight - el.scrollTop - el.clientHeight < AUTO_SCROLL_THRESHOLD_PX
  }, [])

  const createPreviewUrl = useCallback((file: File) => {
    const url = URL.createObjectURL(file)
    objectUrlsRef.current.add(url)
    return url
  }, [])

  const revokePreviewUrl = useCallback((url: string | null | undefined) => {
    if (!url) return
    URL.revokeObjectURL(url)
    objectUrlsRef.current.delete(url)
  }, [])

  const revokeAllPreviewUrls = useCallback(() => {
    for (const url of objectUrlsRef.current) URL.revokeObjectURL(url)
    objectUrlsRef.current.clear()
  }, [])

  const isDocument = id ? (conversations as Conversation[]).some(c => c.id === id && (!!c.storagePath || c.type === 'pdf')) : false

  useEffect(() => {
    if (!id) return
    if (!isDocument) return
    let cancelled = false
    const token = localStorage.getItem(config.auth.tokenKey)
    fetch(`${apiClient.defaults.baseURL}/pdf/${id}/file`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then(res => (res.ok ? res.blob() : null))
      .then(blob => {
        if (blob && !cancelled) setPdfBlobUrl(URL.createObjectURL(blob))
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [id, isDocument])

  useEffect(() => { scrollToBottom() }, [messages, streamingContent, optimisticUserMsg, isStreaming, scrollToBottom])

  const scheduleRender = useCallback((content: string) => {
    targetContentRef.current = content

    if (!smoothLoopActiveRef.current) {
      smoothLoopActiveRef.current = true
      let lastPaint = 0

      const stepLoop = (timestamp: number) => {
        const target = targetContentRef.current
        const currentLen = displayedLengthRef.current
        const diff = target.length - currentLen

        if (diff > 0) {
          // Interpolate bursty network packets so output doesn't freeze, but
          // paint at ~30fps instead of forcing a full markdown parse every frame.
          const step = Math.max(1, Math.min(diff, Math.ceil(diff / 3)))
          const nextLen = currentLen + step

          if (timestamp - lastPaint >= STREAM_RENDER_INTERVAL_MS) {
            lastPaint = timestamp
            displayedLengthRef.current = nextLen
            setStreamingContent(target.slice(0, nextLen))

            if (thinkingRef.current.active) {
              thinkingRef.current.active = false
              setIsThinking(false)
              setThinkingMessage('')
              if (thinkingRef.current.timerId) {
                clearTimeout(thinkingRef.current.timerId)
                thinkingRef.current.timerId = null
              }
              if (thinkingMsgInterval.current) {
                clearTimeout(thinkingMsgInterval.current)
                thinkingMsgInterval.current = null
              }
            }
          }

          rafRef.current = requestAnimationFrame(stepLoop)
        } else {
          // Flush the tail so throttling can never leave the UI short of the
          // content that was actually received.
          if (displayedLengthRef.current !== target.length) {
            displayedLengthRef.current = target.length
            setStreamingContent(target)
          }
          smoothLoopActiveRef.current = false
          rafRef.current = null
        }
      }

      rafRef.current = requestAnimationFrame(stepLoop)
    }
  }, [])

  const syncMessages = async (
    conversationId: string,
    baseline: number,
    expectAssistant: boolean,
  ): Promise<Message[] | null> => {
    const refetch = async () => {
      try {
        await queryClient.refetchQueries({ queryKey: ['messages', conversationId] })
      } catch {
        return null
      }
      const state = queryClient.getQueryState<Message[]>(['messages', conversationId])
      if (!state || state.status === 'error') return null
      return state.data ?? []
    }

    let data = await refetch()
    if (expectAssistant && data) {
      const hasAssistant = data.slice(baseline).some(m => m.role === 'assistant')
      if (!hasAssistant) {
        // A cancelled stream persists its partial response in a finally block
        // on the server, which can land a moment after the client aborts.
        for (const delay of [400, 900]) {
          await new Promise(resolve => setTimeout(resolve, delay))
          data = await refetch()
          if (!data || data.slice(baseline).some(m => m.role === 'assistant')) break
        }
      }
    }
    return data
  }

  const handleSend = async () => {
    if (isSendingRef.current || isStreaming) return

    const text = input.trim()
    if (!text && !attachedImage && !attachedPdf) return

    const image = attachedImage
    const pdf = attachedPdf
    const initialInput = input
    const displayMsg = text || (pdf ? `📄 ${pdf.name}` : '(Image analysis)')
    const baseline = (messages as Message[]).length

    isSendingRef.current = true
    setIsSending(true)

    // Release a preview left over from a previous send that could not be
    // confirmed before starting a new one.
    if (optimisticImagePreview) revokePreviewUrl(optimisticImagePreview)

    let convId = id
    if (!convId) {
      try {
        const res = await chatService.createConversation()
        const created = res.data?.conversation
        if (!created) throw new Error('Could not create a new conversation.')
        convId = created.id
        // This navigation is ours: don't let the id-change effect abort the
        // request we are about to start.
        skipIdResetRef.current = convId
        queryClient.invalidateQueries({ queryKey: ['conversations'] })
        navigate(`/chat/${convId}`, { replace: true })
      } catch (err) {
        isSendingRef.current = false
        setIsSending(false)
        const message = getChatErrorMessage(err)
        setStreamError(message)
        toast.error(message, 'Could not start chat')
        return
      }
    }

    if (!convId) {
      isSendingRef.current = false
      setIsSending(false)
      return
    }

    // Keep streaming callbacks pointed at the conversation we are sending to,
    // even before the navigation/effect below observes the new id.
    activeConvIdRef.current = convId

    // The message has safely reached a conversation. Clear the composer now.
    setInput('')
    setAttachedImage(null)
    setAttachedPdf(null)
    setOptimisticUserMsg(displayMsg)
    setOptimisticPdf(pdf ? { name: pdf.name } : null)
    setOptimisticImagePreview(image?.preview ?? null)
    setStreamingContent('')
    setStreamingSources(null)
    setStreamError(null)
    setUploadState(null)
    setIsStreaming(true)
    setIsThinking(true)
    setThinkingMessage('')
    setSendBaseline(baseline)
    contentRef.current = ''
    targetContentRef.current = ''
    displayedLengthRef.current = 0
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    smoothLoopActiveRef.current = false
    autoScrollRef.current = true
    scrollToBottom(true)
    thinkingRef.current = { active: true, timerId: null }
    if (thinkingMsgInterval.current) clearTimeout(thinkingMsgInterval.current)
    thinkingMsgInterval.current = setTimeout(() => {
      if (thinkingRef.current.active) setThinkingMessage('Still working on this...')
    }, 3500)

    const controller = new AbortController()
    abortRef.current = controller

    const activeConv = (conversations as Conversation[]).find(c => c.id === convId)
    const isDocChat = !!activeConv?.storagePath || activeConv?.type === 'pdf'
    let fullContent = ''
    let failed = false
    let aborted = false

    const showBrainNotification = (saved: number) => {
      if (saved <= 0) return
      setBrainNoti(`Saved ${saved} ${saved === 1 ? 'memory' : 'memories'} to Brain`)
      if (brainNotiTimer.current) clearTimeout(brainNotiTimer.current)
      brainNotiTimer.current = setTimeout(() => setBrainNoti(null), 4000)
    }

    try {
      if (pdf) {
        setUploadState({ progress: 0, label: 'Uploading PDF…' })
        const res = await pdfService.uploadPdf(
          pdf.file,
          convId,
          text || undefined,
          controller.signal,
          (progress) => {
            setUploadState({
              progress,
              label: progress < 100 ? 'Uploading PDF…' : 'Processing document…',
            })
          },
        )
        setUploadState(null)
        if (!res.success) {
          throw new Error('The PDF upload failed. Please try again.')
        }
        if (res.data?.answer) {
          fullContent = res.data.answer
          if (activeConvIdRef.current === convId) setStreamingContent(fullContent)
        } else if (res.data?.answerError) {
          throw new Error(res.data.answerError)
        }
      } else if (image) {
        setUploadState({ progress: 0, label: 'Uploading image…' })
        const res = await chatService.visionChat(
          {
            message: text || '(Image analysis)',
            conversationId: convId,
            image: image.file,
          },
          controller.signal,
          (progress) => {
            setUploadState({
              progress,
              label: progress < 100 ? 'Uploading image…' : 'Analyzing image…',
            })
          },
        )
        setUploadState(null)
        if (!res.success || !res.data) {
          throw new Error('The image analysis request failed. Please try again.')
        }
        fullContent = res.data.answer
        if (activeConvIdRef.current === convId) {
          setStreamingContent(fullContent)
          if (res.data.memorySaved) showBrainNotification(res.data.memorySaved)
        }
      } else if (isDocChat) {
        const res = await pdfService.chat({ message: text, documentId: convId }, controller.signal)
        if (!res.success || !res.data) {
          throw new Error('The document could not answer that question. Please try again.')
        }
        fullContent = res.data.answer
        if (activeConvIdRef.current === convId) setStreamingContent(fullContent)
      } else {
        await chatService.streamChat(
          { message: text, conversationId: convId, tools: { webSearch: webSearchEnabled } },
          (chunk: string) => {
            if (activeConvIdRef.current !== convId) return
            fullContent += chunk
            scheduleRender(fullContent)
          },
          (saved: number) => {
            if (activeConvIdRef.current !== convId) return
            showBrainNotification(saved)
          },
          (sources: { title: string; url: string; description?: string }[]) => {
            if (activeConvIdRef.current !== convId) return
            setStreamingSources(sources)
          },
          controller.signal,
        )
      }
    } catch (err) {
      failed = true
      aborted = controller.signal.aborted
      if (!aborted) {
        const message = getChatErrorMessage(err)
        if (activeConvIdRef.current === convId) setStreamError(message)
      }
    } finally {
      abortRef.current = null
      setUploadState(null)

      // Stop interpolation and flush whatever actually arrived.
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
      smoothLoopActiveRef.current = false
      targetContentRef.current = ''
      displayedLengthRef.current = 0
      contentRef.current = ''
      thinkingRef.current.active = false
      if (thinkingRef.current.timerId) {
        clearTimeout(thinkingRef.current.timerId)
        thinkingRef.current.timerId = null
      }
      if (thinkingMsgInterval.current) {
        clearTimeout(thinkingMsgInterval.current)
        thinkingMsgInterval.current = null
      }
      setThinkingMessage('')

      if (activeConvIdRef.current === convId) {
        setIsStreaming(false)
        setIsThinking(false)
        if (fullContent) setStreamingContent(fullContent)
        else if (failed) setStreamingContent('')
      }

      const fresh = await syncMessages(convId, baseline, fullContent.length > 0)

      if (isMountedRef.current) {
        if (activeConvIdRef.current === convId) {
          const sinceBaseline = fresh ? fresh.slice(baseline) : null
          const serverHasUser = !!sinceBaseline?.some(
            m => m.role === 'user' && m.content === displayMsg,
          )
          const serverHasAssistant = !!sinceBaseline?.some(m => m.role === 'assistant')

          if (fresh === null) {
            // Keep the live message visible rather than erasing content we
            // cannot confirm was persisted.
            setStreamError(
              'Your message was sent, but the conversation could not be refreshed. Check your connection and try again.',
            )
          } else if (!serverHasUser) {
            // The request never reached the server. Restore the composer so
            // text and attachments are not silently lost.
            setOptimisticUserMsg(null)
            setOptimisticPdf(null)
            setOptimisticImagePreview(null)
            setStreamingContent('')
            setStreamingSources(null)
            if (image) {
              setAttachedImage({ file: image.file, preview: image.preview })
            } else if (pdf) {
              setAttachedPdf({ file: pdf.file, name: pdf.name, size: pdf.size })
            }
            if (initialInput) setInput(prev => prev || initialInput)
            if (!aborted) {
              setStreamError('Your message could not be sent. Please try again.')
            }
          } else {
            setOptimisticUserMsg(null)
            setOptimisticPdf(null)
            setStreamingSources(null)
            if (serverHasAssistant || !fullContent) {
              setStreamingContent('')
            }
            if (image) {
              // The server now owns the image; release the optimistic preview.
              revokePreviewUrl(image.preview)
              setOptimisticImagePreview(null)
            }
          }
        }

        isSendingRef.current = false
        setIsSending(false)
        queryClient.invalidateQueries({ queryKey: ['conversations'] })
      }
    }
  }

  const handleStop = useCallback(() => {
    const controller = abortRef.current
    if (!controller) return
    abortRef.current = null
    controller.abort()
  }, [])

  const formatFileSize = (bytes: number) => {
    if (bytes > 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    return `${Math.max(1, Math.round(bytes / 1024))} KB`
  }

  const handleAttachImageFile = (file: File) => {
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      toast.error('Use a JPEG, PNG, or WebP image.', 'Unsupported image')
      return
    }
    if (file.size === 0) {
      toast.error('That image file is empty.', 'Attachment failed')
      return
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      toast.error('Images must be 10 MB or smaller.', 'Image too large')
      return
    }

    if (attachedImage) revokePreviewUrl(attachedImage.preview)
    if (attachedPdf) {
      setAttachedPdf(null)
      toast.info('Replaced the PDF with an image.')
    }

    const preview = createPreviewUrl(file)
    setAttachedImage({ file, preview })
  }

  const handleAttachPdfFile = (file: File) => {
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
    if (!isPdf) {
      toast.error('Only PDF documents can be attached here.', 'Unsupported file')
      return
    }
    if (file.size === 0) {
      toast.error('That PDF file is empty.', 'Attachment failed')
      return
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      toast.error('PDFs must be 10 MB or smaller.', 'PDF too large')
      return
    }

    if (attachedImage) {
      revokePreviewUrl(attachedImage.preview)
      setAttachedImage(null)
      toast.info('Replaced the image with a PDF.')
    }

    setAttachedPdf({ file, name: file.name, size: formatFileSize(file.size) })
  }

  const handleAttachFile = (file: File) => {
    if (ALLOWED_IMAGE_TYPES.has(file.type)) {
      handleAttachImageFile(file)
    } else if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
      handleAttachPdfFile(file)
    } else {
      toast.error('Attach a JPEG, PNG, WebP image, or a PDF document.', 'Unsupported file')
    }
  }

  const handleAttachImage = () => {
    fileRef.current?.click()
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    handleAttachImageFile(file)
    e.target.value = ''
  }

  const handleAttachPdf = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    handleAttachPdfFile(file)
    e.target.value = ''
  }



  useEffect(() => {
    return () => {
      if (pdfBlobUrl) URL.revokeObjectURL(pdfBlobUrl)
    }
  }, [pdfBlobUrl])

  useEffect(() => {
    activeConvIdRef.current = id
  }, [id])

  useEffect(() => {
    if (prevIdRef.current === id) return
    prevIdRef.current = id

    // The send flow navigates from /chat to /chat/:id after creating a
    // conversation. That is our own navigation and must not abort the request.
    if (skipIdResetRef.current === id) {
      skipIdResetRef.current = null
      return
    }
    skipIdResetRef.current = null

    if (abortRef.current) {
      abortRef.current.abort()
      abortRef.current = null
    }
    isSendingRef.current = false
    setIsSending(false)
    setIsStreaming(false)
    setIsThinking(false)
    setUploadState(null)
    setShowPdfViewer(false)
    setPdfBlobUrl(null)
    if (thinkingRef.current.timerId) clearTimeout(thinkingRef.current.timerId)
    if (thinkingMsgInterval.current) clearTimeout(thinkingMsgInterval.current)
    thinkingRef.current.active = false
    setThinkingMessage('')
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    smoothLoopActiveRef.current = false
    targetContentRef.current = ''
    displayedLengthRef.current = 0
    contentRef.current = ''
    setSendBaseline(null)

    // Previews only belong to the conversation we just left.
    revokeAllPreviewUrls()
    setAttachedImage(null)
    setAttachedPdf(null)
    setOptimisticUserMsg(null)
    setOptimisticPdf(null)
    setOptimisticImagePreview(null)
    setStreamingContent('')
    setStreamingSources(null)
    setStreamError(null)
    autoScrollRef.current = true
  }, [id, revokeAllPreviewUrls])

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      if (abortRef.current) {
        abortRef.current.abort()
        abortRef.current = null
      }
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current)
      if (brainNotiTimer.current) clearTimeout(brainNotiTimer.current)
      if (thinkingMsgInterval.current) clearTimeout(thinkingMsgInterval.current)
      if (thinkingRef.current.timerId) clearTimeout(thinkingRef.current.timerId)
      revokeAllPreviewUrls()
    }
  }, [revokeAllPreviewUrls])

  const currentConv = conversations.find(c => c.id === id)
  const currentSettings = currentConv?.settings || {}
  const webSearchEnabled = !!currentSettings.webSearch
  const isWelcomeConversation = !!currentSettings.isWelcome
  const hasApiKeys = keysStatus?.hasKeys ?? true

  const baseline = sendBaseline
  const messagesSinceSend = baseline === null ? [] : (messages as Message[]).slice(baseline)
  const showOptimisticUser =
    !!optimisticUserMsg &&
    !messagesSinceSend.some(m => m.role === 'user' && m.content === optimisticUserMsg)
  const showLiveResponse =
    (isStreaming || !!streamingContent) &&
    !messagesSinceSend.some(m => m.role === 'assistant')

  return (
    <div className="flex h-full">
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleFileChange} />
      <input ref={pdfFileRef} type="file" accept=".pdf" className="hidden" onChange={handleAttachPdf} />

      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {!id ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center px-4">
              <MessageSquare className="size-8 text-base-700 mx-auto mb-3" />
              <p className="text-[14px] text-base-500 mb-3">Select a conversation or create a new one</p>
              <div className="flex items-center gap-2 justify-center flex-wrap">
                <Button variant="primary" size="sm" onClick={async () => {
                  const res = await chatService.createConversation()
                  if (res.data?.conversation) navigate(`/chat/${res.data.conversation.id}`)
                }}>
                  <Plus className="size-3.5" />
                  New Chat
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col min-w-0 min-h-0">
            {/* Header */}
            <div className="flex items-center justify-between h-12 px-4 sm:px-6 border-b border-base-800/50 bg-workspace/80 backdrop-blur-md shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-[14px] font-medium text-base-100 truncate">
                  {currentConv?.title || 'New Chat'}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {isDocument && (
                  <button
                    type="button"
                    onClick={() => setShowPdfViewer(v => !v)}
                    className={cn(
                      'flex items-center gap-1.5 h-7 px-3 rounded-full border text-[12px] transition-all duration-200 cursor-pointer',
                      showPdfViewer
                        ? 'border-accent/40 bg-accent-muted text-accent font-medium'
                        : 'border-base-800 bg-surface/60 text-base-400 hover:text-base-200 hover:border-base-700'
                    )}
                    title="Toggle document viewer"
                  >
                    <FileText className="size-3.5" />
                    <span>Document</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={toggleSearchMutation.isPending}
                  onClick={() => {
                    const currentSettings = currentConv?.settings || {}
                    toggleSearchMutation.mutate({
                      id: id!,
                      settings: { ...currentSettings, webSearch: !currentSettings.webSearch },
                    })
                  }}
                  className={cn(
                    'flex items-center gap-1.5 h-7 px-3 rounded-full border text-[12px] transition-all duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
                    webSearchEnabled
                      ? 'border-accent/40 bg-accent-muted text-accent font-medium'
                      : 'border-base-800 bg-surface/60 text-base-400 hover:text-base-200 hover:border-base-700'
                  )}
                >
                  <Globe className={cn('size-3.5', webSearchEnabled && 'animate-pulse')} />
                  <span>Web Search: {webSearchEnabled ? 'On' : 'Off'}</span>
                </button>
              </div>
            </div>

            <div
              ref={scrollContainerRef}
              onScroll={handleMessageScroll}
              className="flex-1 overflow-y-auto bg-workspace"
            >
            {isLoading && messages.length === 0 && !optimisticUserMsg && !isStreaming && !isThinking && !streamingContent ? (
              <div className="flex items-center justify-center h-full">
                <Loader2 className="size-5 animate-spin text-base-500" />
              </div>
            ) : messages.length === 0 && !optimisticUserMsg && !isStreaming && !isThinking && !streamingContent ? (
              <div className="flex flex-col items-center justify-center min-h-full py-10 px-4 sm:px-6 text-center max-w-2xl mx-auto">
                <motion.div 
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, ease: 'easeOut' }}
                  className="flex flex-col items-center justify-center w-full"
                >
                  <div className="relative mb-5">
                    <div className="absolute -inset-2 rounded-full bg-accent/15 blur-lg" />
                    <div className="relative size-12 rounded-2xl border border-accent/25 bg-accent-muted flex items-center justify-center text-accent shadow-sm">
                      <Sparkles className="size-6" />
                    </div>
                  </div>
                  
                  <h1 className="text-xl sm:text-2xl font-semibold text-base-50 tracking-tight mb-2">
                    How can I help you today?
                  </h1>
                  
                  <p className="text-[13px] text-base-400 max-w-md mb-6 leading-relaxed">
                    Ask anything, debug code, analyze PDFs, or pick a starter below.
                  </p>

                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-base-800/80 bg-surface/70 mb-8 text-[12px] text-base-400">
                    <span className="size-2 rounded-full bg-emerald-400 shrink-0" />
                    <span className="truncate">NVIDIA Nemotron 3.5 Bolt</span>
                    <span className="text-base-700">·</span>
                    <button
                      type="button"
                      onClick={() => navigate('/settings')}
                      className="text-accent hover:underline flex items-center gap-1 font-medium shrink-0 cursor-pointer"
                    >
                      Settings <ArrowRight className="size-3" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-xl">
                    {STARTERS.map((starter, index) => {
                      const Icon = starter.icon
                      return (
                        <button
                          key={index}
                          onClick={() => setInput(starter.prompt)}
                          className="flex flex-col items-start p-4 text-left rounded-2xl border border-base-800/80 bg-surface/50 hover:border-base-700 hover:bg-surface-alt/70 transition-all duration-200 cursor-pointer group w-full"
                        >
                          <div className="flex items-center gap-2.5 mb-1.5">
                            <div className="size-7 rounded-lg bg-base-900/90 border border-base-800 flex items-center justify-center group-hover:border-accent/30 transition-colors">
                              <Icon className="size-3.5 text-base-400 group-hover:text-accent transition-colors duration-200" />
                            </div>
                            <span className="text-[13px] font-medium text-base-100 group-hover:text-base-50 transition-colors duration-200">
                              {starter.title}
                            </span>
                          </div>
                          <p className="text-[12px] text-base-500 leading-relaxed group-hover:text-base-400 transition-colors duration-200">
                            {starter.description}
                          </p>
                        </button>
                      )
                    })}
                  </div>
                </motion.div>
              </div>
            ) : (
              <div className="max-w-[820px] mx-auto py-6 px-4 sm:px-6 space-y-7">
                {(messages as Message[]).map(msg => (
                  <MessageBlock
                    key={msg.id}
                    role={msg.role as 'user' | 'assistant'}
                    content={msg.content}
                    timestamp={msg.createdAt ? formatRelativeTime(msg.createdAt) : undefined}
                    imageUrl={msg.role === 'user' && msg.chatMedia?.mediaType !== 'pdf' ? msg.chatMedia?.url || undefined : undefined}
                    pdfAttachment={msg.role === 'user' && msg.chatMedia?.mediaType === 'pdf' ? { fileName: msg.chatMedia.fileName, url: msg.chatMedia.url || undefined } : undefined}
                    onViewPdf={() => setShowPdfViewer(true)}
                  />
                ))}

                {showOptimisticUser && optimisticUserMsg && (
                  <MessageBlock
                    key="optimistic-user"
                    role="user"
                    content={optimisticUserMsg}
                    imageUrl={optimisticImagePreview || undefined}
                    pdfAttachment={optimisticPdf ? { fileName: optimisticPdf.name } : undefined}
                  />
                )}

                {showLiveResponse && (
                  <MessageBlock
                    key="live-response"
                    role="assistant"
                    content={streamingContent}
                    isStreaming={isStreaming}
                    isThinking={isThinking}
                    thinkingMessage={thinkingMessage}
                    timestamp={isStreaming && streamingContent ? undefined : ''}
                    sources={streamingSources || undefined}
                  />
                )}

                {streamError && !isStreaming && (
                  <div className="rounded-[4px] border border-red-500/30 bg-red-500/5 px-3 py-2">
                    <div className="flex items-start gap-2 text-[11px] text-red-400">
                      <AlertTriangle className="size-3.5 mt-0.5 shrink-0" />
                      <span>{streamError}</span>
                    </div>
                  </div>
                )}

                {isWelcomeConversation && !hasApiKeys && (
                  <div className="rounded-[4px] border border-amber-500/20 bg-amber-500/5 p-4 space-y-3">
                    <div className="flex items-center gap-2">
                      <div className="size-6 rounded-[4px] bg-amber-500 flex items-center justify-center">
                        <KeyRound className="size-3.5 text-neutral-950" />
                      </div>
                      <span className="text-sm font-semibold text-amber-400 font-mono">Connect an AI provider to get started</span>
                    </div>
                    <p className="text-sm text-neutral-400 font-mono leading-relaxed">
                      Add an API key from NVIDIA, OpenAI, Anthropic, or any supported provider to unlock AI-powered chat, document analysis, and more.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="primary" size="sm" onClick={() => navigate('/settings?tab=api-keys')}>
                        <KeyRound className="size-3.5" />
                        Add API Key
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => navigate('/settings?tab=api-keys')}>
                        <Settings className="size-3.5" />
                        Open Settings
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => navigate(`/chat/${id}`)}>
                        <ArrowRight className="size-3.5" />
                        Explore Workspace
                      </Button>
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>
            )}
          </div>
          </div>
        )}

        {brainNoti && (
          <div className="flex items-center justify-center py-1.5 bg-accent-muted border-t border-accent/20 animate-fade-in">
            <div className="flex items-center gap-1.5 text-[11px] text-accent font-mono">
              <BrainCircuit className="size-3.5" />
              <span>{brainNoti}</span>
            </div>
          </div>
        )}

        {id && !hasApiKeys ? (
          <div className="shrink-0 border-t border-base-800 bg-base-950/60 backdrop-blur-sm px-4 py-3">
            <div className="flex items-center justify-between gap-3 max-w-4xl mx-auto">
              <div className="flex items-center gap-2 min-w-0">
                <div className="size-7 rounded-[4px] bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
                  <KeyRound className="size-3.5 text-amber-400" />
                </div>
                <p className="text-sm text-neutral-400 font-mono truncate">
                  <span className="text-amber-400 font-semibold">No API key configured</span> — add one in settings to start chatting
                </p>
              </div>
              <Button variant="primary" size="sm" onClick={() => navigate('/settings?tab=api-keys')}>
                <Settings className="size-3.5" />
                Setup
              </Button>
            </div>
          </div>
        ) : id ? (
          <Composer
            value={input}
            onChange={setInput}
            onSend={handleSend}
            onStop={handleStop}
            disabled={isStreaming || isSending}
            placeholder={isStreaming || isSending ? 'Waiting for response...' : undefined}
            attachedImage={attachedImage}
            attachedPdf={attachedPdf}
            onAttachImage={handleAttachImage}
            onRemoveImage={() => {
              if (attachedImage) revokePreviewUrl(attachedImage.preview)
              setAttachedImage(null)
            }}
            onAttachPdf={() => pdfFileRef.current?.click()}
            onRemovePdf={() => setAttachedPdf(null)}
            onAttachFile={handleAttachFile}
            uploadProgress={uploadState}
            webSearchEnabled={webSearchEnabled}
            togglingWebSearch={toggleSearchMutation.isPending}
            onToggleWebSearch={() => {
              const currentSettings = currentConv?.settings || {}
              toggleSearchMutation.mutate({
                id: id!,
                settings: { ...currentSettings, webSearch: !currentSettings.webSearch },
              })
            }}
          />
        ) : null}
      </div>

      {id && showPdfViewer && pdfBlobUrl && (
        <div className="fixed inset-0 z-40 md:static md:z-auto md:w-[46%] lg:w-[44%] flex flex-col border-l border-base-800/60 bg-surface shrink-0 animate-fade-in">
          <div className="flex items-center justify-between h-12 px-4 border-b border-base-800/60 bg-workspace/90 backdrop-blur-md shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="size-4 text-accent shrink-0" />
              <span className="text-[13px] font-medium text-base-100 truncate">
                {currentConv?.title || 'Document'}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <a
                href={pdfBlobUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="size-8 rounded-xl flex items-center justify-center text-base-400 hover:text-base-100 hover:bg-base-800/70 transition-colors"
                title="Open in new tab"
              >
                <ExternalLink className="size-3.5" />
              </a>
              <button
                type="button"
                onClick={() => setShowPdfViewer(false)}
                className="size-8 rounded-xl flex items-center justify-center text-base-400 hover:text-base-100 hover:bg-base-800/70 transition-colors cursor-pointer"
                title="Close viewer"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>
          <iframe src={pdfBlobUrl} className="flex-1 w-full border-0 bg-base-950" title="Document viewer" />
        </div>
      )}
    </div>
  )
}
