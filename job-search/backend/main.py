import hashlib
import html
import io
import os
import re
import secrets
import time
from contextlib import asynccontextmanager
from datetime import date, datetime, timezone
from pathlib import Path
from threading import Lock
from typing import Literal
from zipfile import ZipFile

import httpx
import pymupdf
from docx import Document
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response, UploadFile
from pwdlib import PasswordHash
from pydantic import BaseModel, Field, HttpUrl
from sqlalchemy import JSON, URL, ForeignKey, String, Text, create_engine, delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column

from agents import MODEL, graph

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
database_url = os.getenv("DATABASE_URL")
if not database_url and os.getenv("POSTGRES_HOST"):
    database_url = URL.create("postgresql+psycopg", username="rolepath",
                              password=os.environ["POSTGRES_PASSWORD"],
                              host=os.environ["POSTGRES_HOST"], database="rolepath")
engine = create_engine(database_url or "sqlite:///rolepath.db", pool_pre_ping=True)
passwords = PasswordHash.recommended()
dummy_password = passwords.hash(secrets.token_urlsafe())
COOKIE = "rolepath_session"
SESSION_SECONDS = 7 * 24 * 3600


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True)
    name: Mapped[str] = mapped_column(String(100))
    password: Mapped[str] = mapped_column(String(255))
    resume: Mapped[str] = mapped_column(Text, default="")
    filename: Mapped[str] = mapped_column(String(255), default="")


class LoginSession(Base):
    __tablename__ = "login_sessions"
    digest: Mapped[str] = mapped_column(String(64), primary_key=True)
    owner: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    expires: Mapped[float]


class Application(Base):
    __tablename__ = "applications"
    id: Mapped[int] = mapped_column(primary_key=True)
    owner: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    details: Mapped[dict] = mapped_column(JSON)


class Result(Base):
    __tablename__ = "results"
    id: Mapped[int] = mapped_column(primary_key=True)
    owner: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    task: Mapped[str] = mapped_column(String(20))
    output: Mapped[dict] = mapped_column(JSON)


@asynccontextmanager
async def lifespan(_app):
    Base.metadata.create_all(engine)
    yield


app = FastAPI(title="Rolepath API", lifespan=lifespan)


@app.middleware("http")
async def protect_mutations(request: Request, call_next):
    if request.method in {"POST", "PUT", "DELETE"} and request.headers.get("sec-fetch-site") == "cross-site":
        return Response(status_code=403)
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


def database():
    with Session(engine) as session:
        yield session


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def current(request: Request, db: Session = Depends(database)):
    token = request.cookies.get(COOKIE, "")
    login = db.get(LoginSession, digest(token)) if token else None
    if not login or login.expires < time.time():
        raise HTTPException(401, "Sign in to continue.")
    return db.get(User, login.owner)


class Credentials(BaseModel):
    email: str = Field(max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
    password: str = Field(min_length=8, max_length=128)


class Profile(BaseModel):
    name: str = Field(min_length=1, max_length=100, pattern=r"\S")


class Registration(Credentials, Profile):
    pass


def session_cookie(response, db, user):
    token = secrets.token_urlsafe(32)
    db.execute(delete(LoginSession).where(LoginSession.expires < time.time()))
    db.add(LoginSession(digest=digest(token), owner=user.id, expires=time.time() + SESSION_SECONDS))
    db.commit()
    response.set_cookie(COOKIE, token, max_age=SESSION_SECONDS, httponly=True, samesite="lax",
                        secure=os.getenv("COOKIE_SECURE", "false").lower() == "true")


@app.get("/api/health")
def health():
    with Session(engine) as db:
        db.execute(select(1))
    return {"status": "ok", "database": engine.dialect.name, "groq_configured": bool(os.getenv("GROQ_API_KEY")), "model": MODEL}


@app.post("/api/register", status_code=201)
def register(data: Registration, response: Response, db: Session = Depends(database)):
    user = User(name=data.name.strip(), email=data.email.lower(), password=passwords.hash(data.password))
    db.add(user)
    try:
        db.flush()
        session_cookie(response, db, user)
    except IntegrityError as exc:
        raise HTTPException(409, "An account already exists for this email.") from exc
    return {"name": user.name}


@app.post("/api/login")
def login(data: Credentials, response: Response, db: Session = Depends(database)):
    user = db.scalar(select(User).where(User.email == data.email.lower()))
    if not passwords.verify(data.password, user.password if user else dummy_password) or not user:
        raise HTTPException(401, "Email or password is incorrect.")
    session_cookie(response, db, user)
    return {"name": user.name}


@app.post("/api/logout")
def logout(response: Response, request: Request, db: Session = Depends(database)):
    token = request.cookies.get(COOKIE)
    if token:
        db.execute(delete(LoginSession).where(LoginSession.digest == digest(token)))
        db.commit()
    response.delete_cookie(COOKIE)
    return {"ok": True}


@app.get("/api/profile")
def profile(user: User = Depends(current)):
    return {"name": user.name, "email": user.email, "filename": user.filename}


@app.put("/api/profile")
def update_profile(data: Profile, user: User = Depends(current), db: Session = Depends(database)):
    user.name = data.name.strip()
    db.commit()
    return profile(user)


@app.post("/api/resume")
def upload_resume(file: UploadFile, user: User = Depends(current), db: Session = Depends(database)):
    filename = Path(file.filename or "").name[:255]
    suffix = Path(filename).suffix.lower()
    if suffix not in {".pdf", ".docx"}:
        raise HTTPException(415, "Upload a PDF or DOCX file.")
    content = file.file.read(5 * 1024 * 1024 + 1)
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(413, "Resume files must be 5 MB or smaller.")
    try:
        if suffix == ".pdf":
            with pymupdf.open(stream=content, filetype="pdf") as document:
                if document.page_count > 40:
                    raise ValueError("Document exceeds page limit")
                extracted = "\n".join(page.get_text() for page in document)
        else:
            with ZipFile(io.BytesIO(content)) as archive:
                if sum(entry.file_size for entry in archive.infolist()) > 30 * 1024 * 1024:
                    raise ValueError("Document exceeds decompressed size limit")
            document = Document(io.BytesIO(content))
            lines = [paragraph.text for paragraph in document.paragraphs]
            lines.extend(" | ".join(cell.text for cell in row.cells) for table in document.tables for row in table.rows)
            extracted = "\n".join(lines)
    except Exception as exc:
        raise HTTPException(422, "The resume could not be read. Use an unlocked PDF or DOCX.") from exc
    if not extracted.strip():
        raise HTTPException(422, "No selectable text was found. Use a text-based PDF or DOCX.")
    if len(extracted) > 48000:
        raise HTTPException(422, "The extracted resume exceeds 48,000 characters.")
    user.resume = extracted.strip()
    user.filename = filename
    db.commit()
    return profile(user)


@app.delete("/api/resume")
def clear_resume(user: User = Depends(current), db: Session = Depends(database)):
    user.resume = user.filename = ""
    db.commit()
    return profile(user)


class ApplicationData(BaseModel):
    title: str = Field(min_length=1, max_length=200, pattern=r"\S")
    company: str = Field(min_length=1, max_length=200, pattern=r"\S")
    status: Literal["Saved", "Applied", "Interview", "Offer", "Closed"] = "Saved"
    url: HttpUrl | None = None
    notes: str = Field(default="", max_length=4000)
    applied_on: date | None = None


def record(row):
    return {"id": row.id, **row.details}


@app.get("/api/applications")
def applications(user: User = Depends(current), db: Session = Depends(database)):
    return [record(row) for row in db.scalars(select(Application).where(Application.owner == user.id).order_by(Application.id.desc()))]


@app.post("/api/applications", status_code=201)
def add_application(data: ApplicationData, user: User = Depends(current), db: Session = Depends(database)):
    row = Application(owner=user.id, details=data.model_dump(mode="json"))
    db.add(row)
    db.commit()
    return record(row)


def owned_application(db, user, item_id):
    row = db.scalar(select(Application).where(Application.id == item_id, Application.owner == user.id))
    if row is None:
        raise HTTPException(404, "Application not found.")
    return row


@app.put("/api/applications/{item_id}")
def update_application(item_id: int, data: ApplicationData, user: User = Depends(current), db: Session = Depends(database)):
    row = owned_application(db, user, item_id)
    row.details = data.model_dump(mode="json")
    db.commit()
    return record(row)


@app.delete("/api/applications/{item_id}", status_code=204)
def remove_application(item_id: int, user: User = Depends(current), db: Session = Depends(database)):
    db.delete(owned_application(db, user, item_id))
    db.commit()


feed_lock = Lock()
feed_cache = []
feed_refresh = 0.0
feed_expiry = 0.0


def job_feed():
    global feed_cache, feed_refresh, feed_expiry
    with feed_lock:
        now = time.monotonic()
        if now < feed_expiry:
            return feed_cache, False
        if now < feed_refresh:
            if feed_cache:
                return feed_cache, True
            raise HTTPException(503, "Arbeitnow is temporarily unavailable. Try again in 15 minutes.")
        feed_refresh = now + 900
        try:
            response = httpx.get("https://www.arbeitnow.com/api/job-board-api", timeout=12)
            response.raise_for_status()
            jobs = response.json()["data"]
            if not isinstance(jobs, list):
                raise ValueError("Invalid jobs list")
            feed_cache = jobs
            feed_expiry = now + 6 * 3600
            return feed_cache, False
        except (httpx.HTTPError, ValueError, KeyError) as exc:
            if feed_cache:
                return feed_cache, True
            raise HTTPException(502, "Arbeitnow could not provide listings. Try again in 15 minutes.") from exc


@app.get("/api/jobs")
def find_jobs(q: str = Query("", max_length=120), location: str = Query("", max_length=100),
              category: str = Query("", max_length=100), remote: bool = False,
              offset: int = Query(0, ge=0), _user: User = Depends(current)):
    jobs, stale = job_feed()
    results = []
    for job in jobs:
        if not job.get("url", "").startswith("https://www.arbeitnow.com/"):
            continue
        description = html.unescape(re.sub(r"<[^>]*>", " ", job.get("description") or ""))
        tags = job.get("tags") or []
        searchable = " ".join([job["title"], job["company_name"], description, *tags]).casefold()
        if any(word not in searchable for word in q.casefold().split()):
            continue
        if location.casefold() not in job["location"].casefold() or (remote and not job["remote"]):
            continue
        if category and category not in tags:
            continue
        results.append({"id": job["slug"], "title": job["title"], "company": job["company_name"],
                        "location": job["location"], "category": tags[0] if tags else "",
                        "remote": job["remote"],
                        "description": " ".join(description.split())[:20000], "url": job["url"],
                        "date": datetime.fromtimestamp(job["created_at"], timezone.utc).isoformat(), "source": "Arbeitnow"})
    return {"jobs": results[offset:offset + 12], "total": len(results), "stale": stale,
            "categories": sorted({tag for job in jobs for tag in (job.get("tags") or [])}, key=str.casefold)}


class AIInput(BaseModel):
    description: str = Field(default="", max_length=20000)
    goal: str = Field(default="", max_length=2000)


AgentTask = Literal["resume", "search", "match", "cover", "tracking", "interview", "career"]


@app.post("/api/agents/{task}")
def run_agent(task: AgentTask, data: AIInput, user: User = Depends(current), db: Session = Depends(database)):
    if task in {"resume", "match", "cover"} and not user.resume:
        raise HTTPException(422, "Upload a resume first.")
    if task in {"match", "cover"} and not data.description.strip():
        raise HTTPException(422, "Provide a job description.")
    context = {"goal": data.goal, "description": data.description, "resume": user.resume}
    if task == "tracking":
        context = {"goal": data.goal, "applications": applications(user, db)[:25], "today": str(date.today())}
    result = graph.invoke({"task": task, "context": context})["result"]
    db.add(Result(owner=user.id, task=task, output=result))
    db.commit()
    return result


@app.get("/api/results")
def history(user: User = Depends(current), db: Session = Depends(database)):
    rows = db.scalars(select(Result).where(Result.owner == user.id).order_by(Result.id.desc()).limit(100))
    return [{"id": row.id, "task": row.task, **row.output} for row in rows]
