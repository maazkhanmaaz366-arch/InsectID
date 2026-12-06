import { useState, useEffect, useRef, useCallback } from 'react'
import { Sparkles, ShieldCheck } from 'lucide-react'
import toast from 'react-hot-toast'
import { API_BASE } from '../config'

export const ADMIN_MODE_OPTIONS = [
  { id: 'auto', label: 'Assistant', icon: Sparkles, color: 'from-emerald-500 to-teal-600' },
  { id: 'admin', label: 'Admin', icon: ShieldCheck, color: 'from-cyan-600 to-blue-700' },
]

export const DEFAULT_COPILOT_FOLLOWUPS = [
  'What insects are dangerous in my area?',
  'First aid for a hornet or wasp sting',
  'How do I tell a honeybee from a wasp?',
]

const ACCEPTED_CHAT_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

export function useCopilotChat({
  user,
  token,
  welcomeMessage = null,
  initialFollowups = DEFAULT_COPILOT_FOLLOWUPS,
  autoLoadThreads = false,
} = {}) {
  const isAdmin = user?.role === 'admin'
  const threadStorageKey = user ? `insectid_active_thread_${user.id || user.email}` : null

  const [threads, setThreads] = useState([])
  const [threadId, setThreadId] = useState(null)
  const [messages, setMessages] = useState(welcomeMessage ? [welcomeMessage] : [])
  const [input, setInput] = useState('')
  const [selectedAgent, setSelectedAgent] = useState('auto')
  const [isLoading, setIsLoading] = useState(false)
  const [pendingAction, setPendingAction] = useState(null)
  const [userLocation, setUserLocation] = useState(null)
  const [insectContext, setInsectContext] = useState(null)
  const [supervisorStatus, setSupervisorStatus] = useState(null)
  const [selectedFile, setSelectedFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState(null)
  const [followups, setFollowups] = useState(initialFollowups)

  const fileInputRef = useRef(null)
  const threadIdRef = useRef(threadId)

  useEffect(() => {
    threadIdRef.current = threadId
    if (threadStorageKey && threadId) {
      localStorage.setItem(threadStorageKey, threadId)
    }
  }, [threadId, threadStorageKey])

  // Acquire approximate user location for regional hospital and species guidance
  useEffect(() => {
    if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setUserLocation({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
          })
        },
        () => {},
        { timeout: 8000 }
      )
    }
  }, [])

  const selectThread = useCallback(
    async (id, { showLoading = true } = {}) => {
      if (!token || !id) return false
      setThreadId(id)
      if (showLoading) setIsLoading(true)
      try {
        const res = await fetch(`${API_BASE}/api/multi-agent/threads/${id}`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (res.ok) {
          const data = await res.json()
          setThreadId(data.thread_id || id)
          if (Array.isArray(data.messages) && (data.messages.length > 0 || !welcomeMessage)) {
            setMessages(data.messages)
          }
          setPendingAction(data.pending_action || null)
          setInsectContext(data.active_specimen || null)
          return true
        }
        if (threadStorageKey) {
          localStorage.removeItem(threadStorageKey)
        }
        setThreadId(null)
        return false
      } catch {
        if (showLoading) toast.error('Failed to load consultation history')
        return false
      } finally {
        if (showLoading) setIsLoading(false)
      }
    },
    [token, threadStorageKey, welcomeMessage]
  )

  const loadThreads = useCallback(async () => {
    if (!token) return []
    try {
      const res = await fetch(`${API_BASE}/api/multi-agent/threads`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) return []
      const data = await res.json()
      const list = Array.isArray(data) ? data : []
      setThreads(list)
      return list
    } catch {
      return []
    }
  }, [token])

  // Restore saved thread on mount/sign-in
  useEffect(() => {
    if (!user || !token) return
    let cancelled = false

    const init = async () => {
      const savedId = threadStorageKey ? localStorage.getItem(threadStorageKey) : null
      if (autoLoadThreads) {
        const list = await loadThreads()
        if (cancelled) return
        if (savedId && !threadIdRef.current && list.some((t) => t.thread_id === savedId)) {
          await selectThread(savedId)
        } else if (list.length > 0 && !threadIdRef.current) {
          await selectThread(list[0].thread_id)
        }
      } else if (savedId && !threadIdRef.current) {
        await selectThread(savedId, { showLoading: false })
      }
    }

    init()
    return () => {
      cancelled = true
    }
  }, [user, token, threadStorageKey, autoLoadThreads, loadThreads, selectThread])

  const startNewChat = useCallback(() => {
    if (threadStorageKey) localStorage.removeItem(threadStorageKey)
    setThreadId(null)
    setInsectContext(null)
    setPendingAction(null)
    setFollowups(initialFollowups)
    setMessages(welcomeMessage ? [welcomeMessage] : [])
  }, [threadStorageKey, initialFollowups, welcomeMessage])

  const deleteThread = useCallback(
    async (id, e) => {
      e?.stopPropagation()
      if (!token) return
      try {
        const res = await fetch(`${API_BASE}/api/multi-agent/threads/${id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        })
        if (res.ok) {
          toast.success('Consultation deleted')
          setThreads((prev) => prev.filter((t) => t.thread_id !== id))
          if (threadIdRef.current === id) {
            startNewChat()
          }
        }
      } catch {
        toast.error('Failed to delete consultation')
      }
    },
    [token, startNewChat]
  )

  const handleImageSelect = useCallback((e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.type && !ACCEPTED_CHAT_IMAGE_TYPES.has(file.type.toLowerCase())) {
      toast.error('Please choose a JPG, PNG, or WebP image')
      return
    }
    if (file.size > 15 * 1024 * 1024) {
      toast.error('Image must be under 15 MB')
      return
    }
    setSelectedFile(file)
    const reader = new FileReader()
    reader.onload = (ev) => setPreviewUrl(ev.target.result)
    reader.readAsDataURL(file)
  }, [])

  const removeSelectedImage = useCallback(() => {
    setSelectedFile(null)
    setPreviewUrl(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }, [])

  const sendImageMessage = useCallback(async () => {
    if (!selectedFile || isLoading) return
    if (!user || !token) {
      toast.error('Please sign in to send photos to the InsectID Assistant.')
      return
    }

    const currentFile = selectedFile
    const currentPreview = previewUrl
    const currentNote = input.trim()

    const userMsg = {
      role: 'user',
      content: currentNote
        ? `Uploaded specimen photo: "${currentNote}"`
        : 'Uploaded specimen photo for identification and safety guidance.',
      image_url: currentPreview,
      tools_executed: [],
    }

    setMessages((prev) => [...prev, userMsg])
    setInput('')
    removeSelectedImage()
    setIsLoading(true)
    setSupervisorStatus('Analyzing your photo...')

    try {
      const formData = new FormData()
      formData.append('file', currentFile)
      if (threadIdRef.current) formData.append('thread_id', threadIdRef.current)
      formData.append('preferred_agent', selectedAgent)
      if (currentNote) formData.append('user_note', currentNote)
      if (userLocation) {
        formData.append('user_lat', userLocation.latitude)
        formData.append('user_lng', userLocation.longitude)
      }

      const res = await fetch(`${API_BASE}/api/multi-agent/upload-image`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      })

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData.detail || 'Could not process the specimen image.')
      }

      const data = await res.json()
      if (data.thread_id) {
        setThreadId(data.thread_id)
        if (autoLoadThreads) loadThreads()
      }

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: data.reply,
          tools_executed: data.tools_executed || [],
          threat_badge:
            data.threat_badge ||
            (data.detection?.danger_level ? `SPECIMEN: ${data.detection.insect_name}` : null),
        },
      ])

      if (data.pending_action) setPendingAction(data.pending_action)
      if (Array.isArray(data.suggested_followups) && data.suggested_followups.length > 0) {
        setFollowups(data.suggested_followups)
      }
    } catch (err) {
      toast.error(err.message || 'Image analysis failed.')
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: '⚠️ ' + (err.message || 'Unable to analyze this image right now.'),
          tools_executed: [],
          threat_badge: null,
        },
      ])
    } finally {
      setIsLoading(false)
      setSupervisorStatus(null)
    }
  }, [
    selectedFile,
    isLoading,
    user,
    token,
    previewUrl,
    input,
    removeSelectedImage,
    selectedAgent,
    userLocation,
    autoLoadThreads,
    loadThreads,
  ])

  const sendUserMessage = useCallback(
    async (queryText) => {
      const textToSend = (queryText ?? input).trim()
      if (!textToSend || isLoading) return
      if (!user || !token) {
        toast.error('Please sign in to chat with the InsectID Assistant.')
        return
      }

      const userMsg = { role: 'user', content: textToSend }
      const historyPayload = [...messages, userMsg].map((m) => ({
        role: m.role,
        content: m.content,
      }))

      setMessages((prev) => [...prev, userMsg])
      if (!queryText) setInput('')
      setIsLoading(true)
      setSupervisorStatus('Thinking...')

      try {
        const response = await fetch(`${API_BASE}/api/multi-agent/stream`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            thread_id: threadIdRef.current,
            messages: historyPayload,
            preferred_agent: selectedAgent,
            insect_context: insectContext,
            user_location: userLocation,
            stream: true,
          }),
        })

        if (!response.ok) {
          if (response.status === 401 || response.status === 403) {
            throw new Error('Please sign in to use the assistant.')
          }
          throw new Error(`Assistant unavailable (HTTP ${response.status})`)
        }

        setMessages((prev) => [
          ...prev,
          { role: 'assistant', content: '', tools_executed: [], threat_badge: null },
        ])

        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        let streamContent = ''
        let streamTools = []
        let streamBadge = null

        while (true) {
          const { value, done } = await reader.read()
          if (done) break

          buffer += decoder.decode(value, { stream: true })
          const parts = buffer.split('\n\n')
          buffer = parts.pop() || ''

          for (const part of parts) {
            const trimmed = part.trim()
            if (!trimmed.startsWith('data: ')) continue
            try {
              const eventData = JSON.parse(trimmed.substring(6))
              if (eventData.event === 'supervisor_routing') {
                setSupervisorStatus('Preparing your answer...')
                if (eventData.thread_id) setThreadId(eventData.thread_id)
              } else if (eventData.event === 'tools_executed') {
                streamTools = eventData.tools || []
                setMessages((prev) => {
                  const updated = [...prev]
                  updated[updated.length - 1] = {
                    ...updated[updated.length - 1],
                    tools_executed: streamTools,
                  }
                  return updated
                })
              } else if (eventData.event === 'hitl_action') {
                setPendingAction(eventData.action)
              } else if (eventData.event === 'token') {
                streamContent += eventData.content
                setMessages((prev) => {
                  const updated = [...prev]
                  updated[updated.length - 1] = {
                    ...updated[updated.length - 1],
                    content: streamContent,
                    tools_executed: streamTools,
                    threat_badge: streamBadge,
                  }
                  return updated
                })
              } else if (eventData.event === 'done') {
                streamBadge = eventData.threat_badge || null
                if (eventData.thread_id) setThreadId(eventData.thread_id)
                if (Array.isArray(eventData.suggested_followups) && eventData.suggested_followups.length > 0) {
                  setFollowups(eventData.suggested_followups)
                }
                setMessages((prev) => {
                  const updated = [...prev]
                  updated[updated.length - 1] = {
                    ...updated[updated.length - 1],
                    threat_badge: streamBadge,
                  }
                  return updated
                })
                setSupervisorStatus(null)
                if (autoLoadThreads) loadThreads()
              }
            } catch {
              // Ignore partial SSE chunk
            }
          }
        }
      } catch (err) {
        toast.error(err.message || 'Unable to reach assistant.')
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: '⚠️ ' + (err.message || 'Something went wrong while generating the response.'),
            tools_executed: [],
            threat_badge: null,
          },
        ])
      } finally {
        setIsLoading(false)
        setSupervisorStatus(null)
      }
    },
    [input, isLoading, user, token, messages, selectedAgent, insectContext, userLocation, autoLoadThreads, loadThreads]
  )

  const resolveHITLAction = useCallback(
    async (decision) => {
      if (!pendingAction || !threadIdRef.current || !token) return
      setIsLoading(true)
      try {
        const res = await fetch(`${API_BASE}/api/multi-agent/threads/${threadIdRef.current}/action`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            action_id: pendingAction.action_id,
            decision,
          }),
        })
        if (!res.ok) throw new Error('Failed to confirm action')
        const data = await res.json()
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: data.reply,
            tools_executed: [],
            threat_badge: null,
          },
        ])
        setPendingAction(null)
        if (autoLoadThreads) selectThread(threadIdRef.current, { showLoading: false })
      } catch (err) {
        toast.error(err.message || 'Error executing action')
      } finally {
        setIsLoading(false)
      }
    },
    [pendingAction, token, autoLoadThreads, selectThread]
  )

  return {
    isAdmin,
    availableSpecialists: isAdmin ? ADMIN_MODE_OPTIONS : [],
    threads,
    threadId,
    setThreadId,
    messages,
    setMessages,
    input,
    setInput,
    selectedAgent,
    setSelectedAgent,
    isLoading,
    pendingAction,
    userLocation,
    insectContext,
    setInsectContext,
    supervisorStatus,
    selectedFile,
    previewUrl,
    followups,
    fileInputRef,
    selectThread,
    loadThreads,
    startNewChat,
    deleteThread,
    handleImageSelect,
    removeSelectedImage,
    sendImageMessage,
    sendUserMessage,
    resolveHITLAction,
  }
}
