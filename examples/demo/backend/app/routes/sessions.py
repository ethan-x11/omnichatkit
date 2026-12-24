
from app.services.session_service import Session, session_service
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter(prefix="/api/sessions", tags=["sessions"])

class CreateSessionRequest(BaseModel):
    title: str | None = None

class UpdateSessionRequest(BaseModel):
    title: str

@router.post("", response_model=Session)
def create_session(request: CreateSessionRequest):
    return session_service.create_session(title=request.title)

@router.get("", response_model=list[Session])
def list_sessions():
    return session_service.list_sessions()

@router.get("/{session_id}", response_model=Session)
def get_session(session_id: str):
    session = session_service.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    return session

@router.put("/{session_id}", response_model=Session)
def update_session(session_id: str, request: UpdateSessionRequest):
    session = session_service.update_session(session_id, request.title)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    return session

@router.delete("/{session_id}")
def delete_session(session_id: str):
    success = session_service.delete_session(session_id)
    if not success:
        raise HTTPException(status_code=404, detail="Session not found")
    return {"status": "ok"}
