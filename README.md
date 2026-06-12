# SubtitleAI v2 — React + TypeScript + Tailwind Setup

## Quick Start

### 1. Backend (same as before)
```bash
cd backend
uvicorn main:app --reload
```

### 2. Frontend (NEW — React + TypeScript + Tailwind)
```bash
cd frontend

# Install dependencies (first time)
npm install

# Start development server
npm run dev
```

Frontend will be at `http://localhost:3000`
Backend API at `http://localhost:8000`

### 3. Build for Production
```bash
cd frontend
npm run build
```

This creates `frontend/dist/` which the backend serves automatically.

## Features

- **Ethereal Shadow** — Animated SVG background with turbulence effects
- **Glassmorphism UI** — Frosted glass cards, headers, controls
- **Video Player** — Built-in player with real-time subtitle overlay
- **Tab Navigation** — Generate / Player / History
- **Subtitle Controls** — Delay, font size, show/hide
- **Click-to-Seek** — Click subtitle lines to jump to timestamp

## Tech Stack

- React 18 + TypeScript
- Tailwind CSS + shadcn/ui patterns
- Framer Motion (for Ethereal Shadow component)
- Lucide React icons
- Vite build tool
