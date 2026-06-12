/**
 * SubtitleAI v2 — Cinematic Frontend Controller
 * 3D particles, video player with subtitle overlay, tab navigation
 */

const API_URL = '';  // Same origin

class SubtitleApp {
    constructor() {
        this.currentJob = null;
        this.pollInterval = null;
        this.selectedFile = null;
        this.backendReady = false;
        this.subtitles = [];
        this.videoFile = null;
        this.history = JSON.parse(localStorage.getItem('subtitleHistory') || '[]');

        this.initElements();
        this.bindEvents();
        this.initParticles();
        this.checkBackendHealth();
        this.renderHistory();
    }

    initElements() {
        // Tabs
        this.navPills = document.querySelectorAll('.nav-pill');
        this.tabContents = document.querySelectorAll('.tab-content');

        // Upload
        this.dropZone = document.getElementById('drop-zone');
        this.fileInput = document.getElementById('file-input');
        this.fileInfo = document.getElementById('file-info');
        this.fileName = document.getElementById('file-name');
        this.fileSize = document.getElementById('file-size');
        this.removeFileBtn = document.getElementById('remove-file');
        this.generateBtn = document.getElementById('generate-btn');

        // Options
        this.languageSelect = document.getElementById('language');
        this.formatSelect = document.getElementById('format');
        this.translateCheck = document.getElementById('translate');

        // Progress
        this.progressSection = document.getElementById('progress-section');
        this.progressBar = document.getElementById('progress-bar');
        this.progressPercent = document.getElementById('progress-percent');
        this.progressStatus = document.getElementById('progress-status');

        // Result
        this.resultSection = document.getElementById('result-section');
        this.previewContent = document.getElementById('preview-content');
        this.downloadBtn = document.getElementById('download-btn');
        this.playBtn = document.getElementById('play-btn');
        this.newJobBtn = document.getElementById('new-job-btn');
        this.resultLanguage = document.getElementById('result-language');
        this.resultSegments = document.getElementById('result-segments');
        this.resultTime = document.getElementById('result-time');

        // Error
        this.errorSection = document.getElementById('error-section');
        this.errorMessage = document.getElementById('error-message');
        this.retryBtn = document.getElementById('retry-btn');

        // Steps
        this.stepNodes = document.querySelectorAll('.step-node');

        // Player
        this.playerVideo = document.getElementById('player-video');
        this.subtitleOverlay = document.getElementById('subtitle-overlay');
        this.playerPlaceholder = document.getElementById('player-placeholder');
        this.ctrlPlay = document.getElementById('ctrl-play');
        this.currentTimeEl = document.getElementById('current-time');
        this.totalTimeEl = document.getElementById('total-time');
        this.delaySlider = document.getElementById('delay-slider');
        this.delayValue = document.getElementById('delay-value');
        this.fontSlider = document.getElementById('font-slider');
        this.fontValue = document.getElementById('font-value');
        this.burnSubtitles = document.getElementById('burn-subtitles');
        this.subtitleTrack = document.getElementById('subtitle-track');
    }

    bindEvents() {
        // Tabs
        this.navPills.forEach(pill => {
            pill.addEventListener('click', () => this.switchTab(pill.dataset.tab));
        });

        // Drag & drop
        ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(event => {
            this.dropZone.addEventListener(event, (e) => {
                e.preventDefault();
                e.stopPropagation();
            });
        });

        ['dragenter', 'dragover'].forEach(event => {
            this.dropZone.addEventListener(event, () => {
                this.dropZone.classList.add('drag-over');
            });
        });

        ['dragleave', 'drop'].forEach(event => {
            this.dropZone.addEventListener(event, () => {
                this.dropZone.classList.remove('drag-over');
            });
        });

        this.dropZone.addEventListener('drop', (e) => {
            const files = e.dataTransfer.files;
            if (files.length) this.handleFile(files[0]);
        });

        this.dropZone.addEventListener('click', () => {
            this.fileInput.click();
        });

        this.fileInput.addEventListener('change', (e) => {
            if (e.target.files.length) this.handleFile(e.target.files[0]);
        });

        this.removeFileBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.clearFile();
        });

        this.generateBtn.addEventListener('click', () => this.startProcessing());

        this.downloadBtn.addEventListener('click', () => this.downloadResult());

        this.playBtn.addEventListener('click', () => this.openPlayer());

        this.newJobBtn.addEventListener('click', () => this.resetAll());

        this.retryBtn.addEventListener('click', () => this.resetAll());

        // Player controls
        this.ctrlPlay.addEventListener('click', () => this.togglePlay());

        this.playerVideo.addEventListener('timeupdate', () => this.updateSubtitles());
        this.playerVideo.addEventListener('loadedmetadata', () => {
            this.totalTimeEl.textContent = this.formatTime(this.playerVideo.duration);
        });

        this.delaySlider.addEventListener('input', (e) => {
            this.delayValue.textContent = e.target.value + 's';
        });

        this.fontSlider.addEventListener('input', (e) => {
            this.fontValue.textContent = e.target.value + 'px';
            this.updateSubtitleStyle();
        });

        this.burnSubtitles.addEventListener('change', () => {
            this.subtitleOverlay.style.display = this.burnSubtitles.checked ? 'block' : 'none';
        });
    }

    switchTab(tabName) {
        this.navPills.forEach(p => p.classList.toggle('active', p.dataset.tab === tabName));
        this.tabContents.forEach(t => t.classList.toggle('active', t.id === `tab-${tabName}`));
    }

    async checkBackendHealth() {
        try {
            const res = await fetch(`${API_URL}/api/health`, { method: 'GET', mode: 'cors' });
            if (res.ok) {
                this.backendReady = true;
                console.log('Backend connected');
            }
        } catch (e) {
            console.warn('Backend not ready yet:', e.message);
        }
    }

    handleFile(file) {
        const maxSize = 500 * 1024 * 1024;
        if (file.size > maxSize) {
            this.showError(`File too large. Max 500MB. Your file: ${this.formatSize(file.size)}`);
            return;
        }

        const allowed = ['.mp4', '.mkv', '.avi', '.mov', '.webm', '.mp3', '.wav', '.m4a', '.flac', '.ogg'];
        const ext = '.' + file.name.split('.').pop().toLowerCase();
        if (!allowed.includes(ext)) {
            this.showError(`Unsupported format: ${ext}`);
            return;
        }

        this.selectedFile = file;
        this.videoFile = file;
        this.fileName.textContent = file.name;
        this.fileSize.textContent = this.formatSize(file.size);
        this.fileInfo.classList.remove('hidden');
        this.generateBtn.disabled = false;
    }

    clearFile() {
        this.selectedFile = null;
        this.fileInput.value = '';
        this.fileInfo.classList.add('hidden');
        this.generateBtn.disabled = true;
    }

    async startProcessing() {
        if (!this.selectedFile) return;

        if (!this.backendReady) {
            try {
                const res = await fetch(`${API_URL}/api/health`, { method: 'GET', mode: 'cors' });
                if (!res.ok) throw new Error('Backend not ready');
                this.backendReady = true;
            } catch (e) {
                this.showError('Backend server is not running or still loading. Check terminal and try again.');
                return;
            }
        }

        this.hideAllSections();
        this.showProgress(true);
        this.updateStep('upload');

        const formData = new FormData();
        formData.append('file', this.selectedFile);
        formData.append('language', this.languageSelect.value);
        formData.append('translate', this.translateCheck.checked);
        formData.append('format', this.formatSelect.value);

        try {
            const response = await fetch(`${API_URL}/api/jobs`, {
                method: 'POST',
                body: formData,
                mode: 'cors',
            });

            if (!response.ok) {
                const err = await response.json().catch(() => ({ detail: `Server error: ${response.status}` }));
                throw new Error(err.detail || `Server error: ${response.status}`);
            }

            const data = await response.json();
            this.currentJob = data.job_id;
            this.startPolling();

        } catch (error) {
            this.showError(error.message || 'Failed to connect to backend.');
        }
    }

    startPolling() {
        if (this.pollInterval) clearInterval(this.pollInterval);

        this.pollInterval = setInterval(async () => {
            try {
                const res = await fetch(`${API_URL}/api/jobs/${this.currentJob}`, {
                    method: 'GET',
                    mode: 'cors',
                });
                if (!res.ok) throw new Error('Failed to fetch job status');

                const job = await res.json();
                this.updateUI(job);

                if (job.status === 'completed') {
                    this.stopPolling();
                    this.showResult(job);
                    this.saveToHistory(job);
                } else if (job.status === 'failed') {
                    this.stopPolling();
                    this.showError(job.error || 'Processing failed');
                }
            } catch (e) {
                console.error('Poll error:', e);
            }
        }, 1000);
    }

    stopPolling() {
        if (this.pollInterval) {
            clearInterval(this.pollInterval);
            this.pollInterval = null;
        }
    }

    updateUI(job) {
        this.progressBar.style.width = `${job.progress}%`;
        this.progressPercent.textContent = `${job.progress}%`;
        this.progressStatus.textContent = job.message || job.status;

        const stepMap = {
            'uploading': 'upload',
            'extracting': 'extract',
            'transcribing': 'transcribe',
            'formatting': 'format',
        };

        const currentStep = stepMap[job.status];
        if (currentStep) {
            this.updateStep(currentStep);
        }
    }

    updateStep(activeStep) {
        const stepOrder = ['upload', 'extract', 'transcribe', 'format'];
        const activeIndex = stepOrder.indexOf(activeStep);

        this.stepNodes.forEach((node, index) => {
            const stepName = node.dataset.step;
            const stepIndex = stepOrder.indexOf(stepName);

            node.classList.remove('active', 'completed');

            if (stepIndex < activeIndex) {
                node.classList.add('completed');
            } else if (stepName === activeStep) {
                node.classList.add('active');
            }
        });
    }

    showResult(job) {
        this.hideAllSections();
        this.resultSection.classList.remove('hidden');

        const langNames = {
            'ml': 'Malayalam', 'hi': 'Hindi', 'ta': 'Tamil', 'te': 'Telugu',
            'kn': 'Kannada', 'en': 'English', 'auto': 'Auto-detected'
        };
        this.resultLanguage.textContent = langNames[job.result?.language] || job.result?.language || 'Unknown';
        this.resultSegments.textContent = `${job.result?.total_segments || 0} segments`;
        this.resultTime.textContent = job.processing_time_seconds 
            ? `${Math.round(job.processing_time_seconds)}s` 
            : 'Done';

        this.subtitles = job.result?.segments || [];

        if (this.subtitles.length > 0) {
            this.previewContent.innerHTML = this.subtitles
                .slice(0, 20)
                .map(s => `
                    <div class="preview-segment">
                        <span class="preview-time">${this.formatTime(s.start)}</span>
                        <span class="preview-text">${this.escapeHtml(s.text)}</span>
                    </div>
                `).join('');

            if (this.subtitles.length > 20) {
                this.previewContent.innerHTML += `
                    <div class="preview-segment">
                        <span class="preview-time">...</span>
                        <span class="preview-text">+${this.subtitles.length - 20} more segments</span>
                    </div>
                `;
            }
        } else {
            this.previewContent.innerHTML = '<p class="preview-text">No preview available</p>';
        }

        // Update subtitle track in player
        this.renderSubtitleTrack();
    }

    renderSubtitleTrack() {
        if (this.subtitles.length === 0) {
            this.subtitleTrack.innerHTML = '<p class="track-empty">No subtitles loaded. Generate subtitles first.</p>';
            return;
        }

        this.subtitleTrack.innerHTML = this.subtitles.map((s, i) => `
            <div class="track-segment" data-index="${i}" data-start="${s.start}" data-end="${s.end}">
                <span class="track-time">${this.formatTime(s.start)}</span>
                <span class="track-text">${this.escapeHtml(s.text)}</span>
            </div>
        `).join('');

        this.subtitleTrack.querySelectorAll('.track-segment').forEach(seg => {
            seg.addEventListener('click', () => {
                const start = parseFloat(seg.dataset.start);
                this.playerVideo.currentTime = start;
                this.playerVideo.play();
            });
        });
    }

    openPlayer() {
        this.switchTab('player');

        if (this.videoFile) {
            const url = URL.createObjectURL(this.videoFile);
            this.playerVideo.src = url;
            this.playerPlaceholder.classList.add('hidden');
            this.ctrlPlay.disabled = false;
        }
    }

    togglePlay() {
        if (this.playerVideo.paused) {
            this.playerVideo.play();
            this.ctrlPlay.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>';
        } else {
            this.playerVideo.pause();
            this.ctrlPlay.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>';
        }
    }

    updateSubtitles() {
        if (!this.burnSubtitles.checked || this.subtitles.length === 0) return;

        const currentTime = this.playerVideo.currentTime;
        const delay = parseFloat(this.delaySlider.value);

        const activeSub = this.subtitles.find(s => 
            currentTime >= s.start + delay && currentTime <= s.end + delay
        );

        if (activeSub) {
            this.subtitleOverlay.innerHTML = `<span class="sub-line" style="font-size: ${this.fontSlider.value}px">${this.escapeHtml(activeSub.text)}</span>`;
        } else {
            this.subtitleOverlay.innerHTML = '';
        }

        this.currentTimeEl.textContent = this.formatTime(currentTime);

        // Highlight active segment in track
        this.subtitleTrack.querySelectorAll('.track-segment').forEach(seg => {
            const start = parseFloat(seg.dataset.start);
            const end = parseFloat(seg.dataset.end);
            seg.classList.toggle('active', currentTime >= start && currentTime <= end);
        });
    }

    updateSubtitleStyle() {
        const subLine = this.subtitleOverlay.querySelector('.sub-line');
        if (subLine) {
            subLine.style.fontSize = this.fontSlider.value + 'px';
        }
    }

    downloadResult() {
        if (!this.currentJob) return;
        const format = this.formatSelect.value;
        const url = `${API_URL}/api/jobs/${this.currentJob}/download?format=${format}`;

        const a = document.createElement('a');
        a.href = url;
        a.download = `subtitles.${format}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    }

    saveToHistory(job) {
        const entry = {
            jobId: this.currentJob,
            fileName: this.selectedFile?.name || 'Unknown',
            language: job.result?.language || 'auto',
            segments: job.result?.total_segments || 0,
            date: new Date().toISOString(),
        };
        this.history.unshift(entry);
        if (this.history.length > 20) this.history.pop();
        localStorage.setItem('subtitleHistory', JSON.stringify(this.history));
        this.renderHistory();
    }

    renderHistory() {
        const list = document.getElementById('history-list');
        if (this.history.length === 0) {
            list.innerHTML = '<p class="history-empty">No history yet. Generate your first subtitles!</p>';
            return;
        }

        list.innerHTML = this.history.map(h => `
            <div class="history-item" onclick="app.loadHistoryJob('${h.jobId}')">
                <div class="history-file">${this.escapeHtml(h.fileName)}</div>
                <div class="history-meta">
                    <span>${h.language}</span>
                    <span>${h.segments} segments</span>
                    <span>${new Date(h.date).toLocaleDateString()}</span>
                </div>
            </div>
        `).join('');
    }

    async loadHistoryJob(jobId) {
        try {
            const res = await fetch(`${API_URL}/api/jobs/${jobId}`);
            if (res.ok) {
                const job = await res.json();
                if (job.status === 'completed') {
                    this.currentJob = jobId;
                    this.showResult(job);
                    this.switchTab('generate');
                }
            }
        } catch (e) {
            console.error('Failed to load history job:', e);
        }
    }

    showProgress(show) {
        this.progressSection.classList.toggle('hidden', !show);
    }

    showError(msg) {
        this.hideAllSections();
        this.errorSection.classList.remove('hidden');
        this.errorMessage.textContent = msg;
    }

    hideAllSections() {
        this.progressSection.classList.add('hidden');
        this.resultSection.classList.add('hidden');
        this.errorSection.classList.add('hidden');
    }

    resetAll() {
        this.stopPolling();
        this.currentJob = null;
        this.clearFile();
        this.hideAllSections();
        document.getElementById('tab-generate').classList.add('active');

        this.progressBar.style.width = '0%';
        this.progressPercent.textContent = '0%';
        this.progressStatus.textContent = 'Initializing...';
        this.stepNodes.forEach(s => s.classList.remove('active', 'completed'));
    }

    formatSize(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
    }

    formatTime(seconds) {
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    // 3D Particle Background
    initParticles() {
        const canvas = document.getElementById('bg-canvas');
        if (!canvas) return;

        const ctx = canvas.getContext('2d');
        let particles = [];
        let mouse = { x: 0, y: 0 };

        const resize = () => {
            canvas.width = window.innerWidth;
            canvas.height = window.innerHeight;
        };
        resize();
        window.addEventListener('resize', resize);

        const createParticles = () => {
            particles = [];
            const count = Math.min(100, Math.floor(window.innerWidth / 15));
            for (let i = 0; i < count; i++) {
                particles.push({
                    x: Math.random() * canvas.width,
                    y: Math.random() * canvas.height,
                    vx: (Math.random() - 0.5) * 0.3,
                    vy: (Math.random() - 0.5) * 0.3,
                    size: Math.random() * 2 + 0.5,
                    opacity: Math.random() * 0.5 + 0.1,
                    color: Math.random() > 0.5 ? '99, 102, 241' : '168, 85, 247'
                });
            }
        };
        createParticles();

        const animate = () => {
            ctx.clearRect(0, 0, canvas.width, canvas.height);

            particles.forEach((p, i) => {
                p.x += p.vx;
                p.y += p.vy;

                if (p.x < 0 || p.x > canvas.width) p.vx *= -1;
                if (p.y < 0 || p.y > canvas.height) p.vy *= -1;

                // Mouse interaction
                const dx = mouse.x - p.x;
                const dy = mouse.y - p.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < 150) {
                    p.x -= dx * 0.01;
                    p.y -= dy * 0.01;
                }

                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(${p.color}, ${p.opacity})`;
                ctx.fill();

                // Connect nearby particles
                for (let j = i + 1; j < particles.length; j++) {
                    const p2 = particles[j];
                    const d = Math.sqrt((p.x - p2.x) ** 2 + (p.y - p2.y) ** 2);
                    if (d < 120) {
                        ctx.beginPath();
                        ctx.moveTo(p.x, p.y);
                        ctx.lineTo(p2.x, p2.y);
                        ctx.strokeStyle = `rgba(${p.color}, ${0.1 * (1 - d / 120)})`;
                        ctx.lineWidth = 0.5;
                        ctx.stroke();
                    }
                }
            });

            requestAnimationFrame(animate);
        };
        animate();

        window.addEventListener('mousemove', (e) => {
            mouse.x = e.clientX;
            mouse.y = e.clientY;
        });
    }
}

// Initialize
const app = new SubtitleApp();
