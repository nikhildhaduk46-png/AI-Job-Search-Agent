# Rolepath

Rolepath is a job-search workspace with a React and Tailwind frontend, FastAPI APIs, PostgreSQL persistence, and seven LangGraph specialists powered by LangChain and Groq's `openai/gpt-oss-20b`.

## Features

- Register and sign in with a server-managed session. The dashboard summarizes your application stages, match scores, and resume status.
- Upload a text-based PDF or DOCX, up to 5 MB, and request a resume review.
- Browse real Arbeitnow listings by keyword, location, category, and remote status. Search covers the provider's latest feed page and has a European focus. AI keyword suggestions are available separately.
- Compare a resume to a job description. The AI estimates fit using skills (50%), experience (30%), and other qualifications (20%). The percentage is a comparison aid.
- Draft a cover letter, prepare technical and HR interview questions, or generate a career and skills plan.
- Save listings, update application stages and notes, and request follow-up suggestions. Application submission takes place on the employer's site.
- Change the profile name and check whether Groq is configured.

## Configuration

Set `GROQ_API_KEY` in the backend environment or an ignored project-root `.env` based on `.env.example`. Keep it out of source control. The supported value of `GROQ_MODEL` is `openai/gpt-oss-20b`. Without a key, AI requests return a configuration error and the other workflows remain available.

Resume extraction runs locally with PyMuPDF and python-docx. The database stores extracted text and AI results. Invoking an AI feature sends the relevant resume, role context, or application records to Groq. Removing the current resume clears its stored text and filename. Previously generated results remain in account history.

## Docker deployment

Provide a strong `POSTGRES_PASSWORD` through the environment or ignored `.env`. From the project directory, run:

```sh
docker compose up --build
```

Open `http://127.0.0.1:8080`. The database uses a named volume. For deployment behind HTTPS, set `COOKIE_SECURE=true` and terminate TLS at the reverse proxy. FastAPI initializes the schema at startup.

## Local development

From the repository root, install Python dependencies and start the API:

```sh
python -m pip install -r backend/requirements.txt
python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Set `DATABASE_URL` to a PostgreSQL connection string using the `postgresql+psycopg` driver. With no database configuration, local development uses SQLite. In a second terminal:

```sh
npm --prefix frontend ci
npm --prefix frontend run dev
```

Open `http://127.0.0.1:5173`. FastAPI exposes OpenAPI documentation at `http://127.0.0.1:8000/docs` and a health endpoint under `/api/health`.

## Integration details

The LangGraph orchestrator dispatches the requested workflow to one of seven task-specific nodes. Agent output is validated before being saved when a structured match score is required. The job feed and tracker are independent of Groq. The project uses the current resume and pasted job text directly, so it requires no vector database.

[Arbeitnow API](https://www.arbeitnow.com/blog/job-board-api) · [Groq and LangChain](https://console.groq.com/docs/langchain)
