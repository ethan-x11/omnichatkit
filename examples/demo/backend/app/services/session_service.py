import uuid
from datetime import datetime

from pydantic import BaseModel, Field


class Session(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    title: str = "New Chat"
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

class SessionService:
    def __init__(self):
        # In-memory store for sessions
        self._sessions: list[dict] = []

    def create_session(self, title: str | None = None) -> dict:
        session = Session()
        if title:
            session.title = title
        
        session_dict = session.model_dump()
        self._sessions.append(session_dict)
        return session_dict

    def get_session(self, session_id: str) -> dict | None:
        for session in self._sessions:
            if session["id"] == session_id:
                return session
        return None

    def list_sessions(self) -> list[dict]:
        return self._sessions

    def update_session(self, session_id: str, title: str) -> dict | None:
        for session in self._sessions:
            if session["id"] == session_id:
                session["title"] = title
                session["updated_at"] = datetime.utcnow()
                return session
        return None

    def delete_session(self, session_id: str) -> bool:
        for i, session in enumerate(self._sessions):
            if session["id"] == session_id:
                del self._sessions[i]
                return True
        return False

# Singleton instance
session_service = SessionService()
