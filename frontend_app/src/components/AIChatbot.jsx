import { useState, useEffect, useRef, useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  MessageCircle, X, Send, Bot, ShieldAlert, Sparkles, AlertTriangle,
  Loader2, MapPin, Lock, LogIn, ShieldCheck, CheckCircle2, XCircle,
  Maximize2, Minimize2, ExternalLink, Image as ImageIcon, Plus
} from 'lucide-react'

import { API_BASE } from '../config'
import { useAuth } from '../contexts/AuthContext'
import { renderChatMarkdown } from '../utils/chatMarkdown'
import { useCopilotChat } from '../hooks/useCopilotChat'

export default function AIChatbot() {
  const { user } = useAuth()
  const { pathname } = useLocation()

  // Hide floating launcher & drawer while already using the full-screen Copilot workspace
  if (pathname === '/copilot') return null

  return <AIChatbotInner key={user?.id || user?.email || 'guest'} />
}

function AIChatbotInner() {
  const navigate = useNavigate()
  const { user, token } = useAuth()
  const [isOpen, setIsOpen] = useState(false)
  const [isExpanded, setIsExpanded] = useState(false)

  const userDisplayName = user?.full_name || user?.username || ''
  const welcomeMessage = useMemo(
    () => ({
      role: 'assistant',
      content: userDisplayName
        ? `Hello **${userDisplayName}**! Welcome to **InsectID Assistant**.\n\nAsk about any insect, upload a photo for identification, or get quick first-aid guidance.\n\nHow can I help you today?`
        : 'Welcome to **InsectID Assistant**.\n\nAsk about any insect, upload a photo for identification, or get quick first-aid guidance.\n\nHow can I help you today?',
      tools_executed: [],
      threat_badge: null,
    }),
    [userDisplayName]
  )

  const {
    isAdmin,
    availableSpecialists,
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
    startNewChat,
    handleImageSelect,
    removeSelectedImage,
    sendImageMessage,
    sendUserMessage,
    resolveHITLAction,
  } = useCopilotChat({ user, token, welcomeMessage })

  const lastMessageRef = useRef(null)
  const sendUserMessageRef = useRef(sendUserMessage)

  useEffect(() => {
    sendUserMessageRef.current = sendUserMessage
  }, [sendUserMessage])

  useEffect(() => {
    if (lastMessageRef.current) {
      lastMessageRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [messages, isOpen, isLoading])

  useEffect(() => {
    const handleContextUpdate = (e) => {
      const data = e.detail
      if (!data?.insect_record) return
      setInsectContext(data.insect_record)
      const noteContext = data.symptomNote ? `\n\n*Your Notes:* "${data.symptomNote}"` : ''
      const isCritical =
        data.coarse_risk_group === 'High_Risk' ||
        data.insect_record.danger_level === 'High Risk' ||
        data.threat_level === 'CRITICAL'

      setSelectedAgent('auto')
      setMessages((prev) => [
        ...prev,
        isCritical
          ? {
              role: 'assistant',
              content: `🚨 **Safety Notice:** High-risk specimen **${data.insect_name}** is currently active.${noteContext}\n\nAsk below about safety precautions, first aid, or general insect details.`,
              tools_executed: [],
              threat_badge: 'CRITICAL RISK ACTIVE',
            }
          : {
              role: 'assistant',
              content: `🌿 Active specimen: **${data.insect_name}** (Risk Level: ${data.threat_level || data.insect_record.danger_level || 'Low'}).${noteContext}\n\nAsk about behavior, habitat, safety, or visual traits.`,
              tools_executed: [],
              threat_badge: null,
            },
      ])
    }

    const handleOpenChat = (e) => {
      setIsOpen(true)
      if (e.detail?.question) {
        sendUserMessageRef.current?.(e.detail.question)
      }
    }

    window.addEventListener('update-ai-context', handleContextUpdate)
    window.addEventListener('open-ai-chat', handleOpenChat)
    return () => {
      window.removeEventListener('update-ai-context', handleContextUpdate)
      window.removeEventListener('open-ai-chat', handleOpenChat)
    }
  }, [setInsectContext, setMessages, setSelectedAgent])

  const handleSubmit = (e) => {
    e.preventDefault()
    if (selectedFile) {
      sendImageMessage()
    } else {
      sendUserMessage(input)
    }
  }

  const handleOpenAuth = () => {
    setIsOpen(false)
    window.dispatchEvent(new CustomEvent('open-auth-modal', { detail: { mode: 'login' } }))
  }

  return (
    <>
      {/* Floating Action Button */}
      <motion.button
        type="button"
        className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-6 right-3 sm:right-6 w-12 h-12 sm:w-14 sm:h-14 bg-gradient-to-r from-emerald-500 via-teal-600 to-indigo-600 rounded-full text-white shadow-xl shadow-emerald-500/35 flex items-center justify-center hover:scale-110 active:scale-95 transition-transform z-40 border-2 sm:border-[3px] border-surface"
        onClick={() => setIsOpen(true)}
        initial={{ scale: 0 }}
        animate={{ scale: isOpen ? 0 : 1 }}
        aria-label="Open InsectID Assistant"
      >
        <MessageCircle size={22} className="sm:hidden" />
        <MessageCircle size={26} className="hidden sm:block" />
        {insectContext && !isOpen && (
          <span className="absolute top-0 right-0 w-3.5 h-3.5 bg-red-500 rounded-full border-2 border-surface animate-pulse" />
        )}
      </motion.button>

      {/* Chat Drawer */}
      <AnimatePresence>
        {isOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[65] sm:hidden"
              onClick={() => setIsOpen(false)}
            />

            <motion.div
              initial={{ opacity: 0, y: '100%' }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 280 }}
              className={`fixed ${
                isExpanded
                  ? 'inset-2 sm:inset-6 md:inset-10 z-[70] max-w-5xl mx-auto w-auto h-auto rounded-3xl shadow-2xl'
                  : 'inset-x-0 bottom-0 sm:bottom-6 sm:right-6 sm:inset-x-auto sm:w-[440px] h-[88vh] sm:h-[620px] max-h-[95vh] rounded-t-3xl sm:rounded-2xl shadow-2xl'
              } bg-surface border-t sm:border border-surface-divider dark:border-divider/10 flex flex-col z-[70] overflow-hidden transition-all duration-300`}
            >
              <div className="w-12 h-1 rounded-full bg-muted/40 mx-auto my-2 sm:hidden shrink-0" />

              {/* Header */}
              <div className="p-3 sm:p-4 bg-gradient-to-r from-emerald-600 via-teal-600 to-indigo-600 text-white flex items-center justify-between shadow-md relative shrink-0">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center backdrop-blur-sm border border-white/30 shrink-0">
                    <Bot size={18} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-bold text-xs sm:text-sm">
                      <span className="truncate">InsectID Assistant</span>
                      {isAdmin && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-900 text-[9px] uppercase tracking-wider font-extrabold flex items-center gap-0.5 shrink-0">
                          <ShieldCheck size={10} /> Admin
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-white/85 font-medium flex items-center gap-1 truncate">
                      {insectContext ? (
                        <span className="truncate">Topic: {insectContext.common_name || insectContext.scientific_name}</span>
                      ) : (
                        <span>Insect Safety &amp; First-Aid Assistant</span>
                      )}
                      {userLocation && (
                        <span className="flex items-center gap-0.5 text-emerald-200 shrink-0">
                          • <MapPin size={9} /> GPS
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {user && (
                    <button
                      type="button"
                      onClick={startNewChat}
                      className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors text-white cursor-pointer"
                      title="Start New Consultation"
                      aria-label="Start new consultation"
                    >
                      <Plus size={14} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setIsOpen(false)
                      navigate('/copilot')
                    }}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors text-white cursor-pointer"
                    title="Open Full-Screen Assistant"
                    aria-label="Open full-screen assistant"
                  >
                    <ExternalLink size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsExpanded((v) => !v)}
                    className="hidden sm:flex w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 items-center justify-center transition-colors text-white cursor-pointer"
                    title={isExpanded ? 'Collapse dialog' : 'Expand dialog'}
                    aria-label={isExpanded ? 'Collapse dialog' : 'Expand dialog'}
                  >
                    {isExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors text-white cursor-pointer"
                    title="Close"
                    aria-label="Close Assistant"
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>

              {!user || !token ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-deep/40 space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-500 flex items-center justify-center shadow-inner">
                    <Lock size={28} />
                  </div>
                  <div className="space-y-1.5 max-w-xs">
                    <h3 className="font-bold text-base text-main">Sign In to Continue</h3>
                    <p className="text-xs text-muted leading-relaxed">
                      Sign in to chat with the InsectID Assistant, upload specimen photos, and save your consultation history.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenAuth}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-primary-500 hover:bg-primary-600 text-white text-xs font-bold transition-all shadow-md hover:shadow-lg active:scale-95"
                  >
                    <LogIn size={15} />
                    <span>Sign In or Register</span>
                  </button>
                </div>
              ) : (
                <>
                  {isAdmin && availableSpecialists.length > 0 && (
                    <div className="flex items-center gap-1.5 p-2 bg-deep/60 border-b border-surface-divider dark:border-divider/10 overflow-x-auto no-scrollbar shrink-0">
                      {availableSpecialists.map((p) => {
                        const Icon = p.icon
                        const isActive = selectedAgent === p.id
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setSelectedAgent(p.id)}
                            className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                              isActive
                                ? `bg-gradient-to-r ${p.color} text-white shadow-sm scale-105`
                                : 'bg-surface text-muted hover:text-main hover:bg-surface-divider/40 border border-surface-divider dark:border-divider/5'
                            }`}
                          >
                            <Icon size={12} />
                            <span>{p.label}</span>
                          </button>
                        )
                      })}
                    </div>
                  )}

                  {insectContext && (
                    <div
                      className={`px-3 py-1.5 text-xs border-b flex items-center justify-between font-medium shrink-0 ${
                        insectContext.danger_level === 'High Risk' || insectContext.danger_level === 'Critical'
                          ? 'bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20'
                          : 'bg-primary-500/10 text-primary-700 dark:text-primary-300 border-primary-500/20'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <ShieldAlert size={14} className="shrink-0" />
                        <span className="truncate">
                          Active: <strong>{insectContext.common_name}</strong>
                        </span>
                      </div>
                      <span className="text-[10px] uppercase font-bold shrink-0">
                        {insectContext.danger_level || 'Cataloged'}
                      </span>
                    </div>
                  )}

                  <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4 bg-deep/30">
                    {messages.map((msg, idx) => (
                      <div
                        key={idx}
                        ref={idx === messages.length - 1 ? lastMessageRef : null}
                        className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                      >
                        {msg.role === 'assistant' && msg.threat_badge && (
                          <div className="mb-1.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/30 shadow-sm animate-pulse">
                            <AlertTriangle size={12} />
                            <span>{msg.threat_badge}</span>
                          </div>
                        )}

                        <div
                          className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm ${
                            msg.role === 'user'
                              ? 'bg-primary-500 text-white rounded-tr-sm shadow-sm'
                              : 'bg-surface border border-surface-divider dark:border-divider/5 text-main rounded-tl-sm shadow-sm'
                          }`}
                        >
                          {msg.image_url && (
                            <div className="mb-2 rounded-xl overflow-hidden border border-white/20 shadow-inner max-w-xs">
                              <img
                                src={
                                  msg.image_url.startsWith('http') ||
                                  msg.image_url.startsWith('data:') ||
                                  msg.image_url.startsWith('blob:')
                                    ? msg.image_url
                                    : `${API_BASE}${msg.image_url}`
                                }
                                alt="Uploaded Specimen"
                                className="w-full h-auto max-h-48 object-cover rounded-xl"
                              />
                            </div>
                          )}

                          {msg.role === 'user' ? (
                            <div className="whitespace-pre-wrap">{msg.content}</div>
                          ) : (
                            renderChatMarkdown(msg.content)
                          )}
                        </div>
                      </div>
                    ))}

                    {isLoading && (
                      <div className="flex justify-start">
                        <div className="bg-surface border border-surface-divider dark:border-divider/5 rounded-2xl rounded-tl-sm px-4 py-3 shadow-sm flex items-center gap-2">
                          <Loader2 size={14} className="animate-spin text-primary-500 shrink-0" />
                          <span className="text-xs text-muted font-medium truncate">
                            {supervisorStatus || 'Thinking...'}
                          </span>
                        </div>
                      </div>
                    )}

                    {pendingAction && (
                      <div className="rounded-xl p-3 bg-amber-500/10 border border-amber-500/30 text-xs space-y-2 max-w-[90%] shadow-md">
                        <div className="flex items-center gap-1.5 font-bold text-amber-700 dark:text-amber-400">
                          <AlertTriangle size={14} />
                          <span>{pendingAction.title}</span>
                        </div>
                        <p className="text-muted leading-relaxed text-[11px]">{pendingAction.description}</p>
                        <div className="flex gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => resolveHITLAction('approved')}
                            disabled={isLoading}
                            className="flex-1 py-1.5 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shadow-sm flex items-center justify-center gap-1 cursor-pointer transition-colors"
                          >
                            <CheckCircle2 size={12} /> Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => resolveHITLAction('rejected')}
                            disabled={isLoading}
                            className="flex-1 py-1.5 px-2.5 rounded-lg bg-surface hover:bg-surface-divider text-muted hover:text-main font-bold text-[11px] border border-surface-divider shadow-sm flex items-center justify-center gap-1 cursor-pointer transition-colors"
                          >
                            <XCircle size={12} /> Decline
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {followups.length > 0 && (
                    <div className="px-3 py-1.5 bg-surface/90 border-t border-surface-divider dark:border-divider/10 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
                      {followups.map((chip, cIdx) => (
                        <button
                          key={cIdx}
                          type="button"
                          onClick={() => sendUserMessage(chip)}
                          disabled={isLoading}
                          className="px-2.5 py-1 rounded-full text-[10px] sm:text-[11px] font-semibold bg-deep hover:bg-primary-500/15 hover:border-primary-500/40 border border-surface-divider dark:border-divider/10 text-muted hover:text-primary-500 dark:hover:text-primary-400 transition-colors shrink-0 disabled:opacity-50 text-left whitespace-nowrap cursor-pointer flex items-center gap-1"
                        >
                          <Sparkles size={10} className="text-primary-500" />
                          <span>{chip}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-surface-divider dark:border-divider/10 bg-surface shrink-0">
                    {previewUrl && (
                      <div className="mb-2 p-1.5 pl-2 pr-2.5 rounded-xl bg-surface-soft border border-surface-divider flex items-center justify-between gap-2 max-w-fit shadow-sm">
                        <div className="flex items-center gap-2">
                          <img src={previewUrl} alt="Preview" className="w-8 h-8 rounded-lg object-cover border border-surface-divider" />
                          <span className="text-[11px] font-medium text-main truncate max-w-[160px]">
                            {selectedFile?.name || 'Specimen Photo'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={removeSelectedImage}
                          className="text-muted hover:text-red-500 transition-colors p-0.5 rounded-full"
                          title="Remove image"
                          aria-label="Remove selected image"
                        >
                          <X size={12} />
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
                        className="w-10 h-10 rounded-full bg-deep hover:bg-surface-soft border border-surface-divider dark:border-divider/10 flex items-center justify-center text-muted hover:text-primary-500 transition-colors cursor-pointer shrink-0"
                        title="Upload specimen photo"
                        aria-label="Upload specimen photo"
                      >
                        <ImageIcon size={16} />
                      </button>

                      <div className="flex-1 relative flex items-center">
                        <input
                          type="text"
                          value={input}
                          onChange={(e) => setInput(e.target.value)}
                          placeholder={
                            selectedFile
                              ? 'Add a note (optional) and send...'
                              : isAdmin && selectedAgent === 'admin'
                              ? 'Ask admin diagnostics or catalog questions...'
                              : 'Ask about an insect, symptoms, or first aid...'
                          }
                          className="w-full bg-deep border border-surface-divider dark:border-divider/10 rounded-full pl-4 pr-11 py-2.5 text-sm text-main outline-none focus:border-primary-500/50 focus:ring-1 focus:ring-primary-500 transition-all placeholder:text-muted/60"
                          disabled={isLoading}
                        />
                        <button
                          type="submit"
                          disabled={(!input.trim() && !selectedFile) || isLoading}
                          aria-label="Send message"
                          className="absolute right-1.5 w-8 h-8 bg-primary-500 hover:bg-primary-600 rounded-full text-white flex items-center justify-center transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm cursor-pointer"
                        >
                          <Send size={13} className="ml-0.5" />
                        </button>
                      </div>
                    </form>
                  </div>
                </>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  )
}
