import { useRef, useState, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  X, RefreshCcw, AlertTriangle, Zap, ZapOff,
  SwitchCamera, Grid, Check, RotateCcw, Sparkles,
  CircleDot, Layers
} from 'lucide-react'

export default function WebcamCaptureModal({ isOpen, onClose, onCapture }) {
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const [stream, setStream] = useState(null)
  const [error, setError] = useState(null)

  // Prevent background scroll when modal is active
  useEffect(() => {
    if (isOpen) {
      const prevOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      return () => {
        document.body.style.overflow = prevOverflow
      }
    }
  }, [isOpen])
  
  // Hardware controls
  const [facingMode, setFacingMode] = useState('environment') // 'environment' or 'user'
  const [hasTorch, setHasTorch] = useState(false)
  const [torchOn, setTorchOn] = useState(false)
  const [zoomLevel, setZoomLevel] = useState(1)
  const [maxHardwareZoom, setMaxHardwareZoom] = useState(1)
  const [showGrid, setShowGrid] = useState(true)

  // Capture mode: 'photo' | 'burst' | 'scrubbing'
  const [captureMode, setCaptureMode] = useState('photo')
  const [isRecordingBurst, setIsRecordingBurst] = useState(false)
  const [burstProgress, setBurstProgress] = useState(0)
  const [extractedFrames, setExtractedFrames] = useState([])
  const [selectedFrameIndex, setSelectedFrameIndex] = useState(0)

  // Haptic feedback helper
  const triggerHaptic = (ms = 15) => {
    if (typeof window !== 'undefined' && navigator.vibrate) {
      try { navigator.vibrate(ms) } catch { /* ignore haptic errors */ }
    }
  }

  const resetState = useCallback(() => {
    setTorchOn(false)
    setZoomLevel(1)
    setIsRecordingBurst(false)
    setBurstProgress(0)
    setExtractedFrames([])
    setSelectedFrameIndex(0)
    setCaptureMode('photo')
  }, [])

  const stopCamera = useCallback(() => {
    const cur = streamRef.current
    if (cur) {
      cur.getTracks().forEach(track => {
        try {
          if (track.getCapabilities?.()?.torch) {
            track.applyConstraints({ advanced: [{ torch: false }] })
          }
        } catch { /* ignore torch reset */ }
        track.stop()
      })
      streamRef.current = null
      setStream(null)
    }
  }, [])

  const startCamera = useCallback(async (faceMode) => {
    setError(null)
    stopCamera()

    try {
      const constraints = {
        video: {
          facingMode: { ideal: faceMode },
          width: { ideal: 1920 },
          height: { ideal: 1080 }
        },
        audio: false
      }

      const mediaStream = await navigator.mediaDevices.getUserMedia(constraints)
      streamRef.current = mediaStream
      setStream(mediaStream)

      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream
      }

      const track = mediaStream.getVideoTracks()[0]
      if (track) {
        const caps = track.getCapabilities ? track.getCapabilities() : {}
        setHasTorch(Boolean(caps.torch))
        if (caps.zoom) {
          setMaxHardwareZoom(caps.zoom.max || 3)
        }
      }
    } catch (err) {
      console.error('Camera initialization failed:', err)
      setError('Could not access camera hardware. Check camera permissions in browser settings.')
    }
  }, [stopCamera])

  // Start / restart camera whenever open or facingMode changes
  useEffect(() => {
    const t = setTimeout(() => {
      if (isOpen) {
        startCamera(facingMode)
      } else {
        stopCamera()
        resetState()
      }
    }, 0)
    return () => {
      clearTimeout(t)
      stopCamera()
    }
  }, [isOpen, facingMode, startCamera, stopCamera, resetState])

  // Toggle Torch / Flashlight
  const toggleTorch = async () => {
    triggerHaptic(25)
    if (!stream) return
    const track = stream.getVideoTracks()[0]
    if (!track) return

    try {
      const nextTorch = !torchOn
      await track.applyConstraints({
        advanced: [{ torch: nextTorch }]
      })
      setTorchOn(nextTorch)
    } catch (e) {
      console.warn('Torch constraint not applied:', e)
      setTorchOn(false)
    }
  }

  // Flip Camera
  const flipCamera = () => {
    triggerHaptic(30)
    setFacingMode(prev => prev === 'environment' ? 'user' : 'environment')
  }

  // Change Zoom (1x, 2x, 3x)
  const applyZoom = async (level) => {
    triggerHaptic(15)
    setZoomLevel(level)
    if (!stream) return

    const track = stream.getVideoTracks()[0]
    if (track && track.getCapabilities?.()?.zoom) {
      try {
        const clampedZoom = Math.min(level, maxHardwareZoom)
        await track.applyConstraints({
          advanced: [{ zoom: clampedZoom }]
        })
      } catch (err) {
        console.warn('Hardware zoom failed, using canvas/CSS scale fallback', err)
      }
    }
  }

  // Take Single Photo
  const takeSinglePhoto = () => {
    triggerHaptic(40)
    if (!videoRef.current) return

    const video = videoRef.current
    const canvas = document.createElement('canvas')
    const vWidth = video.videoWidth || 1280
    const vHeight = video.videoHeight || 720

    canvas.width = vWidth
    canvas.height = vHeight
    const ctx = canvas.getContext('2d')

    if (zoomLevel > 1) {
      // Crop center for digital zoom if hardware didn't handle it
      const cropW = vWidth / zoomLevel
      const cropH = vHeight / zoomLevel
      const startX = (vWidth - cropW) / 2
      const startY = (vHeight - cropH) / 2
      ctx.drawImage(video, startX, startY, cropW, cropH, 0, 0, vWidth, vHeight)
    } else {
      ctx.drawImage(video, 0, 0, vWidth, vHeight)
    }

    canvas.toBlob((blob) => {
      if (!blob) return
      const file = new File([blob], `insect_macro_${Date.now()}.jpg`, { type: 'image/jpeg' })
      onCapture(file)
      onClose()
    }, 'image/jpeg', 0.95)
  }

  // 3-Second High-FPS Burst & Frame Scrubber
  const startBurstRecording = () => {
    triggerHaptic(50)
    if (!videoRef.current) return
    setIsRecordingBurst(true)
    setBurstProgress(0)

    const video = videoRef.current
    const frames = []
    const totalFrames = 15
    const durationMs = 3000
    const intervalMs = durationMs / totalFrames

    const startTime = Date.now()

    const captureInterval = setInterval(() => {
      const elapsed = Date.now() - startTime
      const progress = Math.min(100, Math.round((elapsed / durationMs) * 100))
      setBurstProgress(progress)

      if (video && video.videoWidth) {
        const canvas = document.createElement('canvas')
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
        const ctx = canvas.getContext('2d')

        if (zoomLevel > 1) {
          const cropW = video.videoWidth / zoomLevel
          const cropH = video.videoHeight / zoomLevel
          const startX = (video.videoWidth - cropW) / 2
          const startY = (video.videoHeight - cropH) / 2
          ctx.drawImage(video, startX, startY, cropW, cropH, 0, 0, canvas.width, canvas.height)
        } else {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
        }

        frames.push({
          dataUrl: canvas.toDataURL('image/jpeg', 0.9),
          timestamp: (elapsed / 1000).toFixed(1) + 's',
          canvas
        })
      }

      if (elapsed >= durationMs || frames.length >= totalFrames) {
        clearInterval(captureInterval)
        setIsRecordingBurst(false)
        setExtractedFrames(frames)
        setSelectedFrameIndex(Math.floor(frames.length / 2)) // Default to middle frame
        setCaptureMode('scrubbing')
        triggerHaptic([30, 50, 30])
      }
    }, intervalMs)
  }

  // Confirm selected frame from scrubber
  const confirmSelectedFrame = () => {
    triggerHaptic(30)
    if (!extractedFrames.length) return
    const chosen = extractedFrames[selectedFrameIndex]
    if (!chosen || !chosen.canvas) return

    chosen.canvas.toBlob((blob) => {
      if (!blob) return
      const file = new File([blob], `insect_best_frame_${Date.now()}.jpg`, { type: 'image/jpeg' })
      onCapture(file)
      onClose()
    }, 'image/jpeg', 0.95)
  }

  if (!isOpen) return null

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div 
          initial={{ opacity: 0 }} 
          animate={{ opacity: 1 }} 
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[9999] bg-black text-white flex flex-col justify-between overflow-hidden select-none"
        >
          {/* TOP BAR / CAMERA HUD */}
          <div className="relative z-30 flex items-center justify-between px-3 sm:px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 bg-gradient-to-b from-black/90 via-black/50 to-transparent gap-2">
            {/* Close Button */}
            <button 
              onClick={onClose} 
              aria-label="Close camera"
              className="p-2 sm:p-2.5 rounded-full bg-white/10 hover:bg-white/20 active:scale-95 backdrop-blur-md text-white transition-all shrink-0"
            >
              <X size={18} />
            </button>

            {/* Middle Lens Title (Responsive, never overlaps buttons) */}
            <div className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full bg-white/10 backdrop-blur-md text-[11px] sm:text-xs font-semibold text-emerald-400 border border-emerald-500/20 shrink-0">
              <Sparkles size={12} className="animate-pulse shrink-0" />
              <span>BioMacro Lens</span>
            </div>

            {/* Quick Action Toggles */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Grid Toggle */}
              <button 
                onClick={() => setShowGrid(prev => !prev)}
                title="Toggle Framing Grid"
                className={`p-2 sm:p-2.5 rounded-full backdrop-blur-md transition-all active:scale-95 ${
                  showGrid ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/30' : 'bg-white/10 text-white/70 hover:text-white'
                }`}
              >
                <Grid size={16} />
              </button>

              {/* Torch Toggle (Mobile Flashlight) */}
              {hasTorch && (
                <button 
                  onClick={toggleTorch}
                  title="Flashlight / Torch"
                  className={`p-2 sm:p-2.5 rounded-full backdrop-blur-md transition-all active:scale-95 ${
                    torchOn ? 'bg-amber-400 text-black shadow-lg shadow-amber-400/40 animate-pulse' : 'bg-white/10 text-white/70 hover:text-white'
                  }`}
                >
                  {torchOn ? <Zap size={16} /> : <ZapOff size={16} />}
                </button>
              )}

              {/* Camera Flip Button */}
              <button 
                onClick={flipCamera}
                title="Flip Camera (Front/Rear Macro)"
                className="p-2 sm:p-2.5 rounded-full bg-white/10 hover:bg-white/20 active:scale-95 backdrop-blur-md text-white transition-all"
              >
                <SwitchCamera size={16} />
              </button>
            </div>
          </div>

          {/* MAIN VIEWFINDER & RETICLE AREA */}
          <div className="relative flex-1 w-full bg-black overflow-hidden flex items-center justify-center">
            {error ? (
              <div className="text-center p-6 max-w-sm mx-auto">
                <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center">
                  <AlertTriangle className="text-amber-400" size={32} />
                </div>
                <h3 className="text-base font-bold text-white mb-2">Camera Unavailable</h3>
                <p className="text-xs text-white/70 leading-relaxed mb-6">{error}</p>
                <button 
                  onClick={() => startCamera(facingMode)} 
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold shadow-lg shadow-emerald-500/20 active:scale-95 transition-all"
                >
                  <RefreshCcw size={14} /> Retry Sensor
                </button>
              </div>
            ) : captureMode === 'scrubbing' ? (
              /* BEST-FRAME SCRUBBER PREVIEW */
              <div className="relative w-full h-full flex flex-col items-center justify-center p-2">
                {extractedFrames[selectedFrameIndex] && (
                  <img 
                    src={extractedFrames[selectedFrameIndex].dataUrl} 
                    alt={`Frame ${selectedFrameIndex + 1}`}
                    className="max-h-[65vh] w-auto max-w-full rounded-2xl object-contain shadow-2xl border border-white/10"
                  />
                )}

                <div className="absolute top-4 left-4 bg-black/60 backdrop-blur-md px-3 py-1.5 rounded-full text-xs font-mono font-bold text-emerald-400 border border-emerald-500/30">
                  Frame {selectedFrameIndex + 1} of {extractedFrames.length} ({extractedFrames[selectedFrameIndex]?.timestamp})
                </div>
              </div>
            ) : (
              /* LIVE STREAM VIEWFINDER */
              <div className="relative w-full h-full flex items-center justify-center overflow-hidden">
                <video 
                  ref={videoRef} 
                  autoPlay 
                  playsInline 
                  muted
                  className="w-full h-full object-cover transition-transform duration-200"
                  style={{ transform: `scale(${zoomLevel})` }}
                />

                {/* RULE OF THIRDS GRID */}
                {showGrid && (
                  <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3 opacity-30">
                    <div className="border-r border-b border-white/50" />
                    <div className="border-r border-b border-white/50" />
                    <div className="border-b border-white/50" />
                    <div className="border-r border-b border-white/50" />
                    <div className="border-r border-b border-white/50" />
                    <div className="border-b border-white/50" />
                    <div className="border-r border-white/50" />
                    <div className="border-r border-white/50" />
                    <div />
                  </div>
                )}

                {/* MACRO TARGET & FOCUS RETICLE */}
                <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                  {/* Google Lens Style Framing Brackets */}
                  <div className="relative w-64 h-64 sm:w-80 sm:h-80">
                    {/* Top-Left */}
                    <div className="absolute top-0 left-0 w-8 h-8 border-t-2 border-l-2 border-emerald-400 rounded-tl-xl shadow-sm" />
                    {/* Top-Right */}
                    <div className="absolute top-0 right-0 w-8 h-8 border-t-2 border-r-2 border-emerald-400 rounded-tr-xl shadow-sm" />
                    {/* Bottom-Left */}
                    <div className="absolute bottom-0 left-0 w-8 h-8 border-b-2 border-l-2 border-emerald-400 rounded-bl-xl shadow-sm" />
                    {/* Bottom-Right */}
                    <div className="absolute bottom-0 right-0 w-8 h-8 border-b-2 border-r-2 border-emerald-400 rounded-br-xl shadow-sm" />

                    {/* Circular Macro Center Focus */}
                    <div className="absolute inset-0 m-auto w-20 h-20 rounded-full border border-emerald-400/40 flex items-center justify-center">
                      <div className="w-2 h-2 rounded-full bg-emerald-400 animate-ping opacity-75" />
                      <div className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    </div>
                  </div>
                </div>

                {/* Burst Recording Progress Overlay */}
                {isRecordingBurst && (
                  <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px] flex flex-col items-center justify-center pointer-events-none z-30">
                    <div className="relative w-24 h-24 flex items-center justify-center">
                      <svg className="w-full h-full transform -rotate-90">
                        <circle cx="48" cy="48" r="40" stroke="rgba(255,255,255,0.2)" strokeWidth="6" fill="transparent" />
                        <circle 
                          cx="48" 
                          cy="48" 
                          r="40" 
                          stroke="#ef4444" 
                          strokeWidth="6" 
                          fill="transparent" 
                          strokeDasharray={251.2} 
                          strokeDashoffset={251.2 - (251.2 * burstProgress) / 100}
                          className="transition-all duration-75"
                        />
                      </svg>
                      <span className="absolute text-sm font-bold text-white font-mono">{burstProgress}%</span>
                    </div>
                    <p className="mt-3 text-xs font-semibold text-white/90 tracking-wide uppercase">Recording 3s Specimen Burst...</p>
                    <p className="text-[10px] text-white/60">Hold camera steady on insect</p>
                  </div>
                )}
              </div>
            )}

            {/* FLOATING ZOOM SELECTOR (1x, 2x, 3x) */}
            {captureMode !== 'scrubbing' && (
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 p-1 rounded-full bg-black/60 backdrop-blur-md border border-white/10 shadow-xl">
                {[1, 2, 3].map((lvl) => (
                  <button
                    key={lvl}
                    onClick={() => applyZoom(lvl)}
                    className={`w-9 h-9 rounded-full text-xs font-bold transition-all flex items-center justify-center ${
                      zoomLevel === lvl 
                        ? 'bg-emerald-500 text-white scale-110 shadow-md shadow-emerald-500/40' 
                        : 'text-white/70 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {lvl}x
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* BOTTOM CONTROL DECK */}
          <div className="relative z-30 bg-gradient-to-t from-black via-black/95 to-transparent px-3 sm:px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2 sm:pt-4 flex flex-col items-center gap-2.5 sm:gap-4 shrink-0">
            {captureMode === 'scrubbing' ? (
              /* FRAME SCRUBBER FILMSTRIP & ACTIONS */
              <div className="w-full max-w-xl flex flex-col items-center gap-2.5 sm:gap-3">
                <p className="text-[11px] font-semibold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Layers size={13} /> Slide thumb to pick sharpest frame
                </p>

                {/* Thumb Filmstrip */}
                <div className="w-full overflow-x-auto py-1.5 flex items-center gap-2 no-scrollbar px-2 snap-x">
                  {extractedFrames.map((frame, idx) => (
                    <button
                      key={idx}
                      onClick={() => {
                        triggerHaptic(10)
                        setSelectedFrameIndex(idx)
                      }}
                      className={`relative flex-shrink-0 w-14 h-18 sm:w-16 sm:h-20 rounded-xl overflow-hidden border-2 transition-all snap-center ${
                        selectedFrameIndex === idx 
                          ? 'border-emerald-400 scale-105 shadow-lg shadow-emerald-500/50' 
                          : 'border-white/20 opacity-60 hover:opacity-100'
                      }`}
                    >
                      <img src={frame.dataUrl} alt={`Thumb ${idx}`} className="w-full h-full object-cover" />
                      <span className="absolute bottom-0 inset-x-0 bg-black/70 text-[9px] text-center font-mono py-0.5 text-white/90">
                        {frame.timestamp}
                      </span>
                    </button>
                  ))}
                </div>

                {/* Confirm or Retake Buttons */}
                <div className="flex items-center gap-2.5 w-full mt-1">
                  <button
                    onClick={() => {
                      triggerHaptic(20)
                      setCaptureMode('photo')
                      setExtractedFrames([])
                    }}
                    className="flex-1 py-2.5 sm:py-3 rounded-xl bg-white/10 hover:bg-white/20 active:scale-95 font-semibold text-xs text-white transition-all flex items-center justify-center gap-2"
                  >
                    <RotateCcw size={15} /> Retake
                  </button>
                  <button
                    onClick={confirmSelectedFrame}
                    className="flex-1 py-2.5 sm:py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 font-bold text-xs text-white transition-all shadow-lg shadow-emerald-500/30 flex items-center justify-center gap-2"
                  >
                    <Check size={16} /> Use Selected Frame
                  </button>
                </div>
              </div>
            ) : (
              /* LIVE CAPTURE SHUTTER CONTROLS */
              <>
                {/* Mode Selector Tabs (Photo vs 3s Burst Scrubber) */}
                <div className="flex items-center gap-1.5 sm:gap-2 p-1 rounded-full bg-white/10 backdrop-blur-md text-[11px] sm:text-xs font-semibold shrink-0">
                  <button
                    onClick={() => {
                      triggerHaptic(15)
                      setCaptureMode('photo')
                    }}
                    className={`px-3.5 sm:px-4 py-1.5 rounded-full transition-all ${
                      captureMode === 'photo' 
                        ? 'bg-white text-black shadow-sm font-bold' 
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    Still Photo
                  </button>
                  <button
                    onClick={() => {
                      triggerHaptic(15)
                      setCaptureMode('burst')
                    }}
                    className={`px-3.5 sm:px-4 py-1.5 rounded-full transition-all flex items-center gap-1.5 ${
                      captureMode === 'burst' 
                        ? 'bg-emerald-500 text-white shadow-md shadow-emerald-500/30 font-bold' 
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    <CircleDot size={12} className="animate-pulse" />
                    3s Best-Frame
                  </button>
                </div>

                {/* Responsive Tactile Shutter Button */}
                <div className="flex items-center justify-center w-full py-0.5">
                  {captureMode === 'burst' ? (
                    <button
                      onClick={() => {
                        triggerHaptic(25)
                        startBurstRecording()
                      }}
                      disabled={isRecordingBurst || !!error}
                      className="tactile-shutter-outer group relative w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-40"
                      aria-label="Record Burst Capture"
                    >
                      <div className={`tactile-shutter-inner rounded-full transition-all ${
                        isRecordingBurst 
                          ? 'w-6 h-6 sm:w-7 sm:h-7 rounded-md bg-gradient-to-tr from-rose-600 to-red-500 animate-pulse' 
                          : 'w-12 h-12 sm:w-14 sm:h-14 bg-gradient-to-tr from-rose-600 via-red-500 to-rose-400'
                      }`} />
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        triggerHaptic(25)
                        takeSinglePhoto()
                      }}
                      disabled={!!error}
                      className="tactile-shutter-outer group relative w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-40"
                      aria-label="Capture Still Specimen Photo"
                    >
                      <div className="tactile-shutter-inner w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-gradient-to-b from-white via-slate-100 to-slate-200 border border-white/60 shadow-md" />
                    </button>
                  )}
                </div>

                <p className="text-[10px] sm:text-[11px] text-white/60 text-center">
                  {captureMode === 'burst' 
                    ? 'Records a 3-second rapid clip and lets you pick the sharpest frame' 
                    : 'Tap shutter for immediate macro still capture'}
                </p>
              </>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  )
}
