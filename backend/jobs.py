"""In-memory job tracking (upgrade to Redis for production)"""
import uuid
import asyncio
from datetime import datetime, timedelta
from typing import Dict, Optional, List
from dataclasses import dataclass, field
from pathlib import Path


@dataclass
class Job:
    job_id: str
    status: str
    progress: int = 0
    message: str = ""
    result: Optional[dict] = None
    error: Optional[str] = None
    created_at: datetime = field(default_factory=datetime.now)
    completed_at: Optional[datetime] = None
    started_at: Optional[datetime] = None
    temp_files: List[Path] = field(default_factory=list)
    processing_time: Optional[float] = None

    def to_dict(self):
        return {
            "job_id": self.job_id,
            "status": self.status,
            "progress": self.progress,
            "message": self.message,
            "result": self.result,
            "error": self.error,
            "created_at": self.created_at.isoformat(),
            "completed_at": self.completed_at.isoformat() if self.completed_at else None,
            "processing_time_seconds": self.processing_time,
        }


class JobStore:
    def __init__(self):
        self._jobs: Dict[str, Job] = {}
        self._lock = asyncio.Lock()
        self._active_jobs: set = set()

    async def create(self) -> Job:
        job_id = str(uuid.uuid4())[:12]
        job = Job(job_id=job_id, status="pending")
        async with self._lock:
            self._jobs[job_id] = job
        return job

    async def get(self, job_id: str) -> Optional[Job]:
        return self._jobs.get(job_id)

    async def update(self, job_id: str, **kwargs):
        async with self._lock:
            if job_id in self._jobs:
                job = self._jobs[job_id]
                for key, value in kwargs.items():
                    if hasattr(job, key):
                        setattr(job, key, value)

    async def mark_active(self, job_id: str):
        self._active_jobs.add(job_id)
        await self.update(job_id, started_at=datetime.now())

    async def mark_inactive(self, job_id: str):
        self._active_jobs.discard(job_id)

    def get_active_count(self) -> int:
        return len(self._active_jobs)

    def get_queue_size(self) -> int:
        return len([j for j in self._jobs.values() if j.status in ("pending", "uploading")])

    async def cleanup_old_jobs(self, max_age_hours: int = 24):
        """Remove old completed/failed jobs and their temp files"""
        cutoff = datetime.now() - timedelta(hours=max_age_hours)
        async with self._lock:
            to_remove = [
                job_id for job_id, job in self._jobs.items()
                if job.completed_at and job.completed_at < cutoff
            ]
            for job_id in to_remove:
                job = self._jobs[job_id]
                for file_path in job.temp_files:
                    try:
                        if file_path.exists():
                            file_path.unlink()
                    except Exception:
                        pass
                del self._jobs[job_id]

    async def cleanup(self, job_id: str):
        """Delete temp files associated with job"""
        job = await self.get(job_id)
        if job:
            for file_path in job.temp_files:
                try:
                    if file_path.exists():
                        file_path.unlink()
                except Exception:
                    pass
            async with self._lock:
                if job_id in self._jobs:
                    del self._jobs[job_id]


# Global instance
job_store = JobStore()
