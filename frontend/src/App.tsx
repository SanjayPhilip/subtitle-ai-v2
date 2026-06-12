import { useState, useRef, useEffect, useCallback } from 'react'
import { EtherealShadow } from './components/ui/etheral-shadow'
import { 
  Upload, Play, Pause, Download, Settings, 
  FileVideo, Languages, Subtitles, Clock, 
  ChevronRight, X, Volume2, Maximize, SkipBack, SkipForward,
  Film, Wand2, Sparkles, History
} from 'lucide-react'
import { cn } from './lib/utils'

// Types
interface Segment {
  id: number
  start: number
  end: number
  text: string
  confidence?: number
}

interface JobStatus {
  job_id: string
  status: string
  progress: number
  message: string
  result?: {
    segments: Segment[]
    total_segments: number
    language: string
    file_path: string
  }
  error?: string
  processing_time_seconds?: number
}

interface HistoryEntry {
  jobId: string
  fileName: string
  language: string
  segments: number
  date: string
}

// Utility functions
function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

function formatSize(bytes: number): string {
  if (bytes === 0) return '0 Bytes'
  const k = 1024
  const sizes = ['Bytes', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i]
}

// Glass Card Component
function GlassCard({ children, className, glow = false }: { children: React.ReactNode; className?: string; glow?: boolean }) {
  return (
    <div className={cn(
      "relative overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.03] backdrop-blur-xl",
      glow && "shadow-[0_0_40px_rgba(99,102,241,0.15)]",
      className
    )}>
      {children}
    </div>
  )
}

// Upload Section
function UploadSection({ onJobComplete }: { onJobComplete: (job: JobStatus, file: File) => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [job, setJob] = useState<JobStatus | null>(null)
  const [error, setError] = useState('')
  const [language, setLanguage] = useState('auto')
  const [format, setFormat] = useState('srt')
  const [translate, setTranslate] = useState(false)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const handleFile = (f: File) => {
    const maxSize = 500 * 1024 * 1024
    if (f.size > maxSize) {
      setError(`File too large. Max 500MB. Your file: ${formatSize(f.size)}`)
      return
    }
    const allowed = ['.mp4', '.mkv', '.avi', '.mov', '.webm', '.mp3', '.wav', '.m4a', '.flac', '.ogg']
    const ext = '.' + f.name.split('.').pop()?.toLowerCase()
    if (!allowed.includes(ext)) {
      setError(`Unsupported format: ${ext}`)
      return
    }
    setFile(f)
    setError('')
  }

  const startUpload = async () => {
    if (!file) return
    setUploading(true)
    setError('')

    const formData = new FormData()
    formData.append('file', file)
    formData.append('language', language)
    formData.append('translate', String(translate))
    formData.append('format', format)

    try {
      const res = await fetch('/api/jobs', { method: 'POST', body: formData })
      if (!res.ok) throw new Error((await res.json()).detail || 'Upload failed')
      const data = await res.json()
      setJob(data)
      startPolling(data.job_id, file)
    } catch (e: any) {
      setError(e.message)
      setUploading(false)
    }
  }

  const startPolling = (jobId: string, originalFile: File) => {
    if (pollRef.current) clearInterval(pollRef.current)
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/jobs/${jobId}`)
        if (!res.ok) throw new Error('Failed to fetch')
        const data: JobStatus = await res.json()
        setJob(data)
        if (data.status === 'completed' || data.status === 'failed') {
          if (pollRef.current) clearInterval(pollRef.current)
          setUploading(false)
          if (data.status === 'completed') onJobComplete(data, originalFile)
        }
      } catch (e) {
        console.error('Poll error:', e)
      }
    }, 1000)
  }

  const steps = [
    { id: 'upload', label: 'Upload', icon: Upload },
    { id: 'extract', label: 'Extract', icon: FileVideo },
    { id: 'transcribe', label: 'Transcribe', icon: Wand2 },
    { id: 'format', label: 'Format', icon: Subtitles },
  ]

  const getStepStatus = (stepId: string) => {
    if (!job) return 'pending'
    const stepMap: Record<string, string> = { upload: 'uploading', extract: 'extracting', transcribe: 'transcribing', format: 'formatting' }
    const stepOrder = ['upload', 'extract', 'transcribe', 'format']
    const currentStep = Object.entries(stepMap).find(([_, v]) => v === job.status)?.[0]
    const currentIdx = currentStep ? stepOrder.indexOf(currentStep) : -1
    const stepIdx = stepOrder.indexOf(stepId)
    if (stepIdx < currentIdx) return 'completed'
    if (stepIdx === currentIdx) return 'active'
    return 'pending'
  }

  return (
    <div className="space-y-6">
      {/* Hero */}
      <div className="text-center py-8">
        <h1 className="text-5xl md:text-7xl font-bold tracking-tight">
          <span className="bg-gradient-to-r from-indigo-400 via-purple-400 to-indigo-400 bg-clip-text text-transparent">
            AI-Powered
          </span>
          <br />
          <span className="text-white">Subtitle Generation</span>
        </h1>
        <p className="mt-4 text-lg text-white/60 max-w-xl mx-auto">
          Upload any video. Our neural engine transcribes, translates, and syncs subtitles in 30+ languages.
        </p>
      </div>

      {/* Upload Card */}
      <GlassCard glow={dragOver} className="p-8">
        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]) }}
          onClick={() => document.getElementById('file-input')?.click()}
          className={cn(
            "border-2 border-dashed rounded-xl p-12 text-center cursor-pointer transition-all duration-300",
            dragOver 
              ? "border-indigo-400/50 bg-indigo-400/5 scale-[1.02]" 
              : "border-white/10 hover:border-white/20 hover:bg-white/[0.02]"
          )}
        >
          <input 
            id="file-input" 
            type="file" 
            accept="video/*,audio/*" 
            className="hidden" 
            onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
          />
          <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-gradient-to-br from-indigo-500/20 to-purple-500/20 flex items-center justify-center">
            <Upload className="w-8 h-8 text-indigo-400" />
          </div>
          <h3 className="text-xl font-semibold text-white">Drop your video here</h3>
          <p className="mt-2 text-white/50">or <span className="text-indigo-400 font-medium">browse files</span></p>
          <div className="flex flex-wrap justify-center gap-2 mt-4">
            {['MP4', 'MKV', 'MOV', 'MP3', 'WAV'].map(f => (
              <span key={f} className="px-3 py-1 rounded-full text-xs font-medium bg-white/5 text-white/40 border border-white/10">
                {f}
              </span>
            ))}
          </div>
        </div>

        {/* File Preview */}
        {file && (
          <div className="mt-4 flex items-center gap-4 p-4 rounded-xl bg-white/5 border border-white/10">
            <div className="w-12 h-12 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-500 flex items-center justify-center">
              <Film className="w-6 h-6 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-white font-medium truncate">{file.name}</p>
              <p className="text-white/50 text-sm">{formatSize(file.size)}</p>
            </div>
            <button 
              onClick={(e) => { e.stopPropagation(); setFile(null); setJob(null); setError('') }}
              className="p-2 rounded-lg hover:bg-white/10 text-white/50 hover:text-red-400 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* Options */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
          <div>
            <label className="text-xs font-semibold text-white/50 uppercase tracking-wider mb-2 block">Language</label>
            <select 
              value={language} 
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-indigo-400/50 transition-colors"
            >
              <option value="auto">🌍 Auto Detect</option>
              <optgroup label="Indian Languages">
                <option value="ml">Malayalam</option>
                <option value="hi">Hindi</option>
                <option value="ta">Tamil</option>
                <option value="te">Telugu</option>
                <option value="kn">Kannada</option>
              </optgroup>
              <optgroup label="International">
                <option value="en">English</option>
                <option value="es">Spanish</option>
                <option value="fr">French</option>
                <option value="de">German</option>
                <option value="ja">Japanese</option>
              </optgroup>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-white/50 uppercase tracking-wider mb-2 block">Format</label>
            <select 
              value={format} 
              onChange={(e) => setFormat(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-indigo-400/50 transition-colors"
            >
              <option value="srt">SRT — SubRip</option>
              <option value="vtt">VTT — WebVTT</option>
              <option value="txt">TXT — Plain Text</option>
              <option value="json">JSON — Structured</option>
            </select>
          </div>
        </div>

        <label className="flex items-center gap-3 mt-4 cursor-pointer">
          <div 
            onClick={() => setTranslate(!translate)}
            className={cn(
              "w-12 h-7 rounded-full transition-all duration-300 relative cursor-pointer",
              translate ? "bg-indigo-500" : "bg-white/10"
            )}
          >
            <div className={cn(
              "w-5 h-5 rounded-full bg-white absolute top-1 transition-all duration-300 shadow-lg",
              translate ? "left-6" : "left-1"
            )} />
          </div>
          <span className="text-white/70 font-medium">Translate to English</span>
        </label>

        <button
          onClick={startUpload}
          disabled={!file || uploading}
          className={cn(
            "w-full mt-6 py-4 rounded-xl font-semibold text-lg flex items-center justify-center gap-3 transition-all duration-300",
            file && !uploading
              ? "bg-gradient-to-r from-indigo-500 to-purple-500 text-white hover:shadow-[0_0_30px_rgba(99,102,241,0.4)] hover:scale-[1.02]"
              : "bg-white/5 text-white/30 cursor-not-allowed"
          )}
        >
          {uploading ? (
            <>
              <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              Processing...
            </>
          ) : (
            <>
              <Sparkles className="w-5 h-5" />
              Generate Subtitles
            </>
          )}
        </button>
      </GlassCard>

      {/* Error */}
      {error && (
        <GlassCard className="p-6 border-red-500/20 bg-red-500/5">
          <div className="flex items-center gap-3 text-red-400">
            <X className="w-5 h-5" />
            <p>{error}</p>
          </div>
        </GlassCard>
      )}

      {/* Progress */}
      {job && job.status !== 'completed' && job.status !== 'failed' && (
        <GlassCard className="p-8">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-semibold text-white">Processing</h3>
            <span className="text-2xl font-bold bg-gradient-to-r from-indigo-400 to-purple-400 bg-clip-text text-transparent">
              {job.progress}%
            </span>
          </div>
          <div className="h-2 bg-white/5 rounded-full overflow-hidden mb-4">
            <div 
              className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 rounded-full transition-all duration-500 relative"
              style={{ width: `${job.progress}%` }}
            >
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent animate-shimmer" />
            </div>
          </div>
          <p className="text-white/60 text-sm mb-6">{job.message}</p>

          <div className="flex items-center justify-between">
            {steps.map((step, i) => {
              const status = getStepStatus(step.id)
              const Icon = step.icon
              return (
                <div key={step.id} className="flex items-center">
                  <div className={cn(
                    "flex flex-col items-center gap-2",
                    status === 'completed' && "text-green-400",
                    status === 'active' && "text-indigo-400",
                    status === 'pending' && "text-white/30"
                  )}>
                    <div className={cn(
                      "w-10 h-10 rounded-full flex items-center justify-center border-2 transition-all duration-300",
                      status === 'completed' && "bg-green-500/20 border-green-400",
                      status === 'active' && "bg-indigo-500/20 border-indigo-400 shadow-[0_0_15px_rgba(99,102,241,0.3)]",
                      status === 'pending' && "bg-white/5 border-white/10"
                    )}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-medium">{step.label}</span>
                  </div>
                  {i < steps.length - 1 && (
                    <div className={cn(
                      "w-12 h-0.5 mx-2 rounded-full transition-all duration-500",
                      status === 'completed' ? "bg-green-400/50" : "bg-white/10"
                    )} />
                  )}
                </div>
              )
            })}
          </div>
        </GlassCard>
      )}
    </div>
  )
}

// Video Player Section
function PlayerSection({ 
  videoFile, 
  subtitles, 
  jobId 
}: { 
  videoFile: File | null; 
  subtitles: Segment[]; 
  jobId: string | null 
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [subtitleDelay, setSubtitleDelay] = useState(0)
  const [subtitleSize, setSubtitleSize] = useState(18)
  const [showSubtitles, setShowSubtitles] = useState(true)
  const [activeSegment, setActiveSegment] = useState<number>(-1)
  const [videoUrl, setVideoUrl] = useState<string>('')

  useEffect(() => {
    if (videoFile) {
      const url = URL.createObjectURL(videoFile)
      setVideoUrl(url)
      return () => URL.revokeObjectURL(url)
    }
  }, [videoFile])

  const togglePlay = () => {
    if (videoRef.current) {
      if (isPlaying) {
        videoRef.current.pause()
      } else {
        videoRef.current.play()
      }
      setIsPlaying(!isPlaying)
    }
  }

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      const time = videoRef.current.currentTime
      setCurrentTime(time)

      // Find all active segments (handles overlapping subtitles)
      const activeIndices = subtitles
        .map((s, i) => ({ idx: i, active: time >= s.start + subtitleDelay && time <= s.end + subtitleDelay }))
        .filter(x => x.active)
        .map(x => x.idx)

      setActiveSegment(activeIndices.length > 0 ? activeIndices[0] : -1)
    }
  }

  const handleLoadedMetadata = () => {
    if (videoRef.current) {
      setDuration(videoRef.current.duration)
    }
  }

  const seekToSegment = (segment: Segment) => {
    if (videoRef.current) {
      // Seek to segment start, accounting for delay
      const targetTime = Math.max(0, segment.start + subtitleDelay)
      videoRef.current.currentTime = targetTime
      videoRef.current.play()
      setIsPlaying(true)
    }
  }

  const activeSubtitles = subtitles.filter(s => 
    currentTime >= s.start + subtitleDelay && currentTime <= s.end + subtitleDelay
  )

  const downloadSubtitle = () => {
    if (!jobId) return
    const a = document.createElement('a')
    a.href = `/api/jobs/${jobId}/download?format=srt`
    a.download = 'subtitles.srt'
    a.click()
  }

  return (
    <div className="space-y-6">
      <div className="text-center py-8">
        <h1 className="text-4xl md:text-5xl font-bold text-white">Video Player</h1>
        <p className="mt-2 text-white/60">Watch with synchronized subtitles</p>
      </div>

      <GlassCard className="overflow-hidden">
        {/* Video Area */}
        <div className="relative aspect-video bg-black">
          {videoUrl ? (
            <>
              <video
                ref={videoRef}
                src={videoUrl}
                className="w-full h-full"
                onTimeUpdate={handleTimeUpdate}
                onLoadedMetadata={handleLoadedMetadata}
                onEnded={() => setIsPlaying(false)}
              />

              {/* Subtitle Overlay */}
              {showSubtitles && (
                <div className="absolute bottom-16 left-0 right-0 text-center px-8 pointer-events-none z-10">
                  {subtitles.filter(s => 
                    currentTime >= s.start + subtitleDelay && currentTime <= s.end + subtitleDelay
                  ).map((sub, idx) => (
                    <span 
                      key={idx}
                      className="inline-block px-4 py-2 rounded-lg bg-black/70 backdrop-blur-sm text-white font-medium mb-1"
                      style={{ fontSize: `${subtitleSize}px` }}
                    >
                      {sub.text}
                    </span>
                  ))}
                </div>
              )}

              {/* Play Overlay */}
              {!isPlaying && (
                <div 
                  className="absolute inset-0 flex items-center justify-center bg-black/30 cursor-pointer"
                  onClick={togglePlay}
                >
                  <div className="w-20 h-20 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center hover:bg-white/30 transition-colors">
                    <Play className="w-8 h-8 text-white ml-1" />
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="text-center text-white/40">
                <Film className="w-16 h-16 mx-auto mb-4 opacity-50" />
                <p className="text-lg">No video loaded</p>
                <p className="text-sm mt-1">Generate subtitles first</p>
              </div>
            </div>
          )}
        </div>

        {/* Controls */}
        <div className="p-4 bg-white/5 border-t border-white/10">
          <div className="flex items-center gap-4">
            <button 
              onClick={togglePlay}
              disabled={!videoUrl}
              className="w-10 h-10 rounded-full bg-indigo-500 flex items-center justify-center text-white hover:bg-indigo-400 transition-colors disabled:opacity-30"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>

            <div className="text-sm font-mono text-white/70">
              <span>{formatTime(currentTime)}</span>
              <span className="mx-2 text-white/30">/</span>
              <span>{formatTime(duration)}</span>
            </div>

            {/* Progress Bar */}
            <div className="flex-1 h-1 bg-white/10 rounded-full overflow-hidden">
              <div 
                className="h-full bg-indigo-400 rounded-full transition-all"
                style={{ width: `${duration ? (currentTime / duration) * 100 : 0}%` }}
              />
            </div>

            <button 
              onClick={downloadSubtitle}
              disabled={!jobId}
              className="p-2 rounded-lg hover:bg-white/10 text-white/70 hover:text-white transition-colors disabled:opacity-30"
              title="Download subtitles"
            >
              <Download className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Settings */}
        <div className="p-4 border-t border-white/10 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="text-xs font-semibold text-white/50 uppercase mb-2 block">Subtitle Delay</label>
            <input 
              type="range" 
              min="-5" 
              max="5" 
              step="0.1" 
              value={subtitleDelay}
              onChange={(e) => setSubtitleDelay(parseFloat(e.target.value))}
              className="w-full accent-indigo-400"
            />
            <span className="text-sm text-white/60">{subtitleDelay}s</span>
          </div>
          <div>
            <label className="text-xs font-semibold text-white/50 uppercase mb-2 block">Font Size</label>
            <input 
              type="range" 
              min="12" 
              max="32" 
              step="1" 
              value={subtitleSize}
              onChange={(e) => setSubtitleSize(parseInt(e.target.value))}
              className="w-full accent-indigo-400"
            />
            <span className="text-sm text-white/60">{subtitleSize}px</span>
          </div>
          <div className="flex items-center">
            <label className="flex items-center gap-3 cursor-pointer">
              <div 
                onClick={() => setShowSubtitles(!showSubtitles)}
                className={cn(
                  "w-10 h-6 rounded-full transition-all relative",
                  showSubtitles ? "bg-indigo-500" : "bg-white/10"
                )}
              >
                <div className={cn(
                  "w-4 h-4 rounded-full bg-white absolute top-1 transition-all",
                  showSubtitles ? "left-5" : "left-1"
                )} />
              </div>
              <span className="text-white/70 text-sm">Show Subtitles</span>
            </label>
          </div>
        </div>
      </GlassCard>

      {/* Subtitle Track */}
      {subtitles.length > 0 && (
        <GlassCard className="p-4 max-h-64 overflow-y-auto">
          <h3 className="text-sm font-semibold text-white/50 uppercase mb-3">Subtitle Track</h3>
          <div className="space-y-1">
            {subtitles.map((seg, i) => {
              const isActive = currentTime >= seg.start + subtitleDelay && currentTime <= seg.end + subtitleDelay
              return (
                <div
                  key={i}
                  onClick={() => seekToSegment(seg)}
                  className={cn(
                    "flex items-center gap-3 p-2 rounded-lg cursor-pointer transition-all",
                    isActive
                      ? "bg-indigo-500/20 border-l-2 border-indigo-400" 
                      : "hover:bg-white/5 border-l-2 border-transparent"
                  )}
                >
                  <span className="text-xs font-mono text-indigo-400 w-12 flex-shrink-0">
                    {formatTime(seg.start)}
                  </span>
                  <span className="text-sm text-white/80">{seg.text}</span>
                </div>
              )
            })}
          </div>
        </GlassCard>
      )}
    </div>
  )
}

// History Section
function HistorySection({ history, onLoad }: { history: HistoryEntry[]; onLoad: (jobId: string) => void }) {
  return (
    <div className="space-y-6">
      <div className="text-center py-8">
        <h1 className="text-4xl md:text-5xl font-bold text-white">History</h1>
        <p className="mt-2 text-white/60">Your recent subtitle generations</p>
      </div>

      <GlassCard className="p-6">
        {history.length === 0 ? (
          <div className="text-center py-12 text-white/40">
            <History className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p>No history yet. Generate your first subtitles!</p>
          </div>
        ) : (
          <div className="space-y-3">
            {history.map((h, i) => (
              <div 
                key={i}
                onClick={() => onLoad(h.jobId)}
                className="flex items-center gap-4 p-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 hover:border-indigo-400/30 cursor-pointer transition-all"
              >
                <div className="w-10 h-10 rounded-lg bg-indigo-500/20 flex items-center justify-center">
                  <Film className="w-5 h-5 text-indigo-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-white font-medium truncate">{h.fileName}</p>
                  <div className="flex gap-3 mt-1 text-xs text-white/50">
                    <span>{h.language}</span>
                    <span>{h.segments} segments</span>
                    <span>{new Date(h.date).toLocaleDateString()}</span>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-white/30" />
              </div>
            ))}
          </div>
        )}
      </GlassCard>
    </div>
  )
}

// Main App
function App() {
  const [activeTab, setActiveTab] = useState<'generate' | 'player' | 'history'>('generate')
  const [completedJob, setCompletedJob] = useState<JobStatus | null>(null)
  const [videoFile, setVideoFile] = useState<File | null>(null)
  const [history, setHistory] = useState<HistoryEntry[]>(() => {
    const saved = localStorage.getItem('subtitleHistory')
    return saved ? JSON.parse(saved) : []
  })

  const handleJobComplete = (job: JobStatus, file: File) => {
    setCompletedJob(job)
    setVideoFile(file)
    const entry: HistoryEntry = {
      jobId: job.job_id,
      fileName: file.name,
      language: job.result?.language || 'auto',
      segments: job.result?.total_segments || 0,
      date: new Date().toISOString(),
    }
    const newHistory = [entry, ...history].slice(0, 20)
    setHistory(newHistory)
    localStorage.setItem('subtitleHistory', JSON.stringify(newHistory))
  }

  const loadHistoryJob = async (jobId: string) => {
    try {
      const res = await fetch(`/api/jobs/${jobId}`)
      if (res.ok) {
        const job = await res.json()
        if (job.status === 'completed') {
          setCompletedJob(job)
          setActiveTab('player')
        }
      }
    } catch (e) {
      console.error('Failed to load history job:', e)
    }
  }

  const tabs = [
    { id: 'generate' as const, label: 'Generate', icon: Wand2 },
    { id: 'player' as const, label: 'Player', icon: Play },
    { id: 'history' as const, label: 'History', icon: History },
  ]

  return (
    <div className="min-h-screen bg-[#0a0a0f] text-white relative overflow-hidden">
      {/* Ethereal Shadow Background */}
      <EtherealShadow 
        color="rgba(99, 102, 241, 0.15)"
        animation={{ scale: 80, speed: 60 }}
        noise={{ opacity: 0.5, scale: 1.5 }}
        sizing="fill"
      />

      {/* Content */}
      <div className="relative z-10">
        {/* Header */}
        <header className="sticky top-0 z-50 backdrop-blur-xl bg-white/[0.03] border-b border-white/[0.08]">
          <div className="max-w-5xl mx-auto px-4 py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-500 flex items-center justify-center shadow-lg shadow-indigo-500/20">
                <Subtitles className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-lg font-bold bg-gradient-to-r from-indigo-400 to-purple-400 bg-clip-text text-transparent">
                  SubtitleAI
                </h1>
                <p className="text-[10px] text-white/40 uppercase tracking-widest">Cinematic Intelligence</p>
              </div>
            </div>

            <nav className="flex gap-1 bg-white/5 p-1 rounded-full">
              {tabs.map(tab => {
                const Icon = tab.icon
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      "flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all",
                      activeTab === tab.id
                        ? "bg-gradient-to-r from-indigo-500 to-purple-500 text-white shadow-lg shadow-indigo-500/25"
                        : "text-white/50 hover:text-white/80 hover:bg-white/5"
                    )}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="hidden sm:inline">{tab.label}</span>
                  </button>
                )
              })}
            </nav>
          </div>
        </header>

        {/* Main Content */}
        <main className="max-w-5xl mx-auto px-4 py-8">
          {activeTab === 'generate' && (
            <UploadSection onJobComplete={handleJobComplete} />
          )}
          {activeTab === 'player' && (
            <PlayerSection 
              videoFile={videoFile} 
              subtitles={completedJob?.result?.segments || []} 
              jobId={completedJob?.job_id || null}
            />
          )}
          {activeTab === 'history' && (
            <HistorySection history={history} onLoad={loadHistoryJob} />
          )}
        </main>

        {/* Footer */}
        <footer className="border-t border-white/[0.08] mt-20 py-8 text-center">
          <p className="text-white/30 text-sm">Powered by Faster-Whisper & FastAPI</p>
          <div className="flex justify-center gap-6 mt-3">
            <a href="#" className="text-white/30 hover:text-indigo-400 text-sm transition-colors">Documentation</a>
            <a href="#" className="text-white/30 hover:text-indigo-400 text-sm transition-colors">GitHub</a>
            <a href="#" className="text-white/30 hover:text-indigo-400 text-sm transition-colors">Report Issue</a>
          </div>
        </footer>
      </div>
    </div>
  )
}

export default App
