import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Bot, Send, AlertTriangle, Plus, Trash2, Zap, CheckCircle2,
  XCircle, Clock, Image as ImageIcon, X, History, Lock, LogIn
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { API_BASE } from '../config'
import { renderChatMarkdown } from '../utils/chatMarkdown'
import { useCopilotChat } from '../hooks/useCopilotChat'

export default function CopilotPage() {
  const { user } = useAuth()
  return <CopilotPageInner key={user?.id || user?.email || 'guest'} />
}

function CopilotPageInner() {
  const { user, token } = useAuth()
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false)
  const messagesEndRef = useRef(null)

  const {
    isAdmin,
    availableSpecialists,
    threads,
    threadId: activeThreadId,
    messages,
    input,
    setInput,
    selectedAgent,
    setSelectedAgent,
    isLoading,
    pendingAction,
    supervisorStatus,
    selectedFile,
    previewUrl,
    followups,
    fileInputRef,
    selectThread,
    startNewChat,
    deleteThread,
    handleImageSelect,
    removeSelectedImage,
    sendImageMessage,
    sendUserMessage,
    resolveHITLAction,
  } = useCopilotChat({
    user,
    token,
    autoLoadThreads: true,
  })

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isLoading])

  const handleSubmit = (e) => {
    e.preventDefault()
    if (selectedFile) {
      sendImageMessage()
    } else {
      sendUserMessage(input)
    }
  }

  const handleOpenAuth = () => {
    window.dispatchEvent(new CustomEvent('open-auth-modal', { detail: { mode: 'login' } }))
  }

  return (
    <div className="flex-1 flex flex-col h-[calc(100dvh-7.75rem)] lg:h-[calc(100dvh-5.5rem)] min-h-[460px] rounded-2xl border border-surface-divider dark:border-divider/10 bg-deep overflow-hidden shadow-soft">
      {/* Top Banner */}
      <div className="px-3 sm:px-4 py-2.5 sm:py-3 bg-surface border-b border-surface-divider dark:border-divider/10 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          {user && token && (
            <button
              type="button"
              onClick={() => setMobileHistoryOpen(true)}
              className="md:hidden flex items-center justify-center w-9 h-9 rounded-xl bg-deep border border-surface-divider dark:border-divider/15 text-muted hover:text-main shrink-0"
              aria-label="Open consultation history"
              title="Consultation History"
            >
              <History size={17} />
            </button>
          )}
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-emerald-500 via-teal-600 to-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <Bot size={19} />
          </div>
          <div className="min-w-0">
            <h1 className="font-head font-bold text-sm sm:text-base text-main truncate">InsectID Copilot</h1>
            <p className="text-[11px] text-muted truncate">
              Ask about insects, upload photos, or review first-aid and safety guidance.
            </p>
          </div>
        </div>

        {user && token && (
          <button
            type="button"
            onClick={startNewChat}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-xs font-bold transition-all shadow-sm shrink-0 min-h-[38px]"
          >
            <Plus size={14} />
            <span className="hidden sm:inline">New Consultation</span>
          </button>
        )}
      </div>

      {!user || !token ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-500 flex items-center justify-center shadow-inner">
            <Lock size={30} />
          </div>
          <div className="space-y-1.5 max-w-sm">
            <h2 className="font-head font-bold text-lg text-main">Sign In to Use Copilot</h2>
            <p className="text-xs sm:text-sm text-muted leading-relaxed">
              Sign in to upload insect photos, ask safety questions, and access saved consultations across devices.
            </p>
          </div>
          <button
            type="button"
            onClick={handleOpenAuth}
            className="btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-2"
          >
            <LogIn size={16} /> Sign In or Register
          </button>
        </div>
      ) : (
        <div className="flex-1 flex overflow-hidden relative">
          {/* Desktop Threads Sidebar */}
          <aside className="w-64 border-r border-surface-divider dark:border-divider/10 bg-surface/50 hidden md:flex flex-col shrink-0">
            <div className="p-3 border-b border-surface-divider dark:border-divider/10 flex items-center justify-between text-xs font-bold text-muted uppercase tracking-wider">
              <span>Consultation History</span>
              <Clock size={13} />
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {threads.length === 0 ? (
                <div className="p-4 text-center text-xs text-muted">No saved consultations yet.</div>
              ) : (
                threads.map((t) => (
                  <div
                    key={t.thread_id}
                    className={`p-2 rounded-xl text-xs flex items-center justify-between gap-1 transition-colors ${
                      activeThreadId === t.thread_id
                        ? 'bg-primary-500/15 border border-primary-500/30 font-bold text-primary-600 dark:text-primary-400'
                        : 'hover:bg-surface-divider/40 text-muted hover:text-main'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => selectThread(t.thread_id)}
                      className="flex-1 min-w-0 text-left px-1 py-0.5"
                    >
                      <div className="truncate font-semibold">{t.title}</div>
                      <div className="text-[10px] opacity-75">{t.message_count || 0} messages</div>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => deleteThread(t.thread_id, e)}
                      className="p-1.5 hover:text-red-500 transition-colors rounded shrink-0"
                      title="Delete thread"
                      aria-label={`Delete consultation ${t.title}`}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </aside>

          {/* Mobile Threads Slide-Over Drawer */}
          <AnimatePresence>
            {mobileHistoryOpen && (
              <>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60] md:hidden"
                  onClick={() => setMobileHistoryOpen(false)}
                />
                <motion.aside
                  initial={{ x: '-100%' }}
                  animate={{ x: 0 }}
                  exit={{ x: '-100%' }}
                  transition={{ type: 'spring', damping: 28, stiffness: 300 }}
                  className="fixed inset-y-0 left-0 w-72 max-w-[85vw] bg-surface border-r border-surface-divider dark:border-divider/15 z-[65] flex flex-col md:hidden shadow-2xl"
                >
                  <div className="p-4 border-b border-surface-divider dark:border-divider/10 flex items-center justify-between">
                    <span className="text-xs font-bold text-main uppercase tracking-wider flex items-center gap-2">
                      <Clock size={14} className="text-primary-500" /> Consultation History
                    </span>
                    <button
                      type="button"
                      onClick={() => setMobileHistoryOpen(false)}
                      className="p-1.5 rounded-lg text-muted hover:text-main"
                      aria-label="Close history"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto p-2 space-y-1">
                    {threads.length === 0 ? (
                      <div className="p-6 text-center text-xs text-muted">No saved consultations yet.</div>
                    ) : (
                      threads.map((t) => (
                        <div
                          key={t.thread_id}
                          className={`p-2 rounded-xl text-xs flex items-center justify-between gap-1 ${
                            activeThreadId === t.thread_id
                              ? 'bg-primary-500/15 border border-primary-500/30 font-bold text-primary-600 dark:text-primary-400'
                              : 'hover:bg-surface-divider/40 text-muted hover:text-main'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              selectThread(t.thread_id)
                              setMobileHistoryOpen(false)
                            }}
                            className="flex-1 min-w-0 text-left px-1 py-1"
                          >
                            <div className="truncate font-semibold">{t.title}</div>
                            <div className="text-[10px] opacity-75">{t.message_count || 0} messages</div>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => deleteThread(t.thread_id, e)}
                            className="p-2 hover:text-red-500 transition-colors rounded shrink-0"
                            aria-label={`Delete consultation ${t.title}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </motion.aside>
              </>
            )}
          </AnimatePresence>

          {/* Conversation Canvas */}
          <div className="flex-1 flex flex-col bg-deep/40 overflow-hidden min-w-0">
            {isAdmin && availableSpecialists.length > 0 && (
              <div className="p-2 border-b border-surface-divider dark:border-divider/10 bg-surface/80 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
                {availableSpecialists.map((s) => {
                  const Icon = s.icon
                  const isActive = selectedAgent === s.id
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelectedAgent(s.id)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                        isActive
                          ? `bg-gradient-to-r ${s.color} text-white shadow-sm scale-105`
                          : 'bg-surface text-muted hover:text-main hover:bg-surface-divider/40 border border-surface-divider dark:border-divider/5'
                      }`}
                    >
                      <Icon size={12} />
                      <span>{s.label}</span>
                    </button>
                  )
                })}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-4">
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-3">
                  <div className="w-14 h-14 rounded-2xl bg-primary-500/10 text-primary-500 flex items-center justify-center">
                    <Bot size={28} />
                  </div>
                  <h2 className="font-bold text-base text-main">InsectID Copilot Ready</h2>
                  <p className="text-xs text-muted max-w-sm">
                    Start typing or upload a photo to ask about any insect, its behavior, or first-aid guidance.
                  </p>
                </div>
              ) : (
                messages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[90%] sm:max-w-[85%] rounded-2xl px-4 py-3 text-sm shadow-sm ${
                        m.role === 'user'
                          ? 'bg-primary-500 text-white rounded-tr-sm'
                          : 'bg-surface border border-surface-divider dark:border-divider/10 text-main rounded-tl-sm'
                      }`}
                    >
                      {m.image_url && (
                        <div className="mb-2.5 rounded-xl overflow-hidden border border-white/20 shadow-inner max-w-xs sm:max-w-sm">
                          <img
                            src={
                              m.image_url.startsWith('http') ||
                              m.image_url.startsWith('data:') ||
                              m.image_url.startsWith('blob:')
                                ? m.image_url
                                : `${API_BASE}${m.image_url}`
                            }
                            alt="Uploaded Specimen"
                            className="w-full h-auto max-h-56 object-cover rounded-xl"
                          />
                        </div>
                      )}
                      {m.role === 'user' ? (
                        <div className="whitespace-pre-wrap leading-relaxed">{m.content}</div>
                      ) : (
                        renderChatMarkdown(m.content)
                      )}
                    </div>
                  </div>
                ))
              )}

              {isLoading && (
                <div className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-surface border border-surface-divider dark:border-divider/10 max-w-fit shadow-sm text-xs text-muted">
                  <Zap size={14} className="animate-spin text-amber-500" />
                  <span>{supervisorStatus || 'Thinking...'}</span>
                </div>
              )}

              {pendingAction && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="rounded-2xl p-4 bg-amber-500/10 border-2 border-amber-500/40 shadow-xl space-y-3 max-w-lg"
                >
                  <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-bold text-xs uppercase tracking-wider">
                    <AlertTriangle size={16} />
                    <span>{pendingAction.title}</span>
                  </div>
                  <p className="text-xs text-main leading-relaxed">{pendingAction.description}</p>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => resolveHITLAction('approved')}
                      disabled={isLoading}
                      className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md flex items-center justify-center gap-1.5 transition-all"
                    >
                      <CheckCircle2 size={14} />
                      <span>Approve &amp; Proceed</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => resolveHITLAction('rejected')}
                      disabled={isLoading}
                      className="flex-1 py-2 px-3 rounded-xl bg-surface hover:bg-surface-divider text-muted hover:text-main font-bold text-xs border border-surface-divider shadow-sm flex items-center justify-center gap-1.5 transition-all"
                    >
                      <XCircle size={14} />
                      <span>Decline Action</span>
                    </button>
                  </div>
                </motion.div>
              )}

              <div ref={messagesEndRef} />
            </div>

            <div className="p-3 sm:p-4 border-t border-surface-divider dark:border-divider/10 bg-surface shrink-0">
              {followups.length > 0 && !isLoading && (
                <div className="mb-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap">
                  {followups.slice(0, 3).map((q, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => sendUserMessage(q)}
                      className="text-xs px-3 py-1.5 rounded-full bg-surface-soft hover:bg-primary-500/10 text-muted hover:text-primary-600 dark:hover:text-primary-400 border border-surface-divider dark:border-divider/15 transition-colors cursor-pointer whitespace-nowrap sm:whitespace-normal shrink-0 sm:shrink max-w-full"
                      title={q}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}

              {previewUrl && (
                <div className="mb-2.5 p-1.5 pl-2.5 pr-3 rounded-xl bg-surface-soft border border-surface-divider flex items-center justify-between gap-3 max-w-fit shadow-sm">
                  <div className="flex items-center gap-2">
                    <img src={previewUrl} alt="Preview" className="w-9 h-9 rounded-lg object-cover border border-surface-divider" />
                    <span className="text-xs font-medium text-main truncate max-w-[200px]">
                      {selectedFile?.name || 'Specimen Photo'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={removeSelectedImage}
                    className="text-muted hover:text-red-500 transition-colors p-1 rounded-full cursor-pointer"
                    title="Remove image"
                    aria-label="Remove selected image"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              <form onSubmit={handleSubmit} className="flex gap-2 relative items-center">
                <input
                  type="file"
                  ref={fileInputRef}
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={handleImageSelect}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isLoading}
                  className="w-11 h-11 rounded-full bg-deep hover:bg-surface-soft border border-surface-divider dark:border-divider/10 flex items-center justify-center text-muted hover:text-primary-500 transition-colors cursor-pointer shrink-0"
                  title="Upload specimen photo"
                  aria-label="Upload specimen photo"
                >
                  <ImageIcon size={18} />
                </button>

                <div className="flex-1 relative flex items-center">
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={
                      selectedFile
                        ? 'Add a note (optional) and send...'
                        : 'Ask about sting symptoms, safety steps, or insect features...'
                    }
                    disabled={isLoading}
                    className="w-full bg-deep border border-surface-divider dark:border-divider/10 rounded-full pl-4 sm:pl-5 pr-12 py-3 text-sm text-main outline-none focus:border-primary-500 focus:ring-1 focus:ring-primary-500 transition-all placeholder:text-muted/60"
                  />
                  <button
                    type="submit"
                    disabled={(!input.trim() && !selectedFile) || isLoading}
                    aria-label="Send message"
                    className="absolute right-1.5 w-8 h-8 rounded-full bg-primary-500 hover:bg-primary-600 text-white flex items-center justify-center shadow-md disabled:opacity-50 transition-all cursor-pointer"
                  >
                    <Send size={14} />
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
