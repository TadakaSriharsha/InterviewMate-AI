# InterviewMate AI

InterviewMate AI is a Flask interview-practice app with SQLite persistence, per-user progress analytics, and downloadable PDF reports.

## Run locally (Windows PowerShell)

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Set a private `SECRET_KEY` in `.env` before using real accounts. Add `OPENAI_API_KEY` only if you want the optional AI-powered features. Then start the development server:

```powershell
$env:FLASK_APP = "app.py"
flask run
```

Open `http://127.0.0.1:5000`. The app creates or updates the SQLite database at `DATABASE_PATH` (defaults to `interviewmate.db`).

## Redeploy on Render

The repository includes a Render Blueprint in `render.yaml`. Connect the repository in Render or trigger a deploy for the existing web service; its build command installs `requirements.txt` and Gunicorn starts `app:app`. Set the listed mail and AI environment variables in the Render dashboard when those features are needed. Do not commit `.env` or API credentials.

The current free-service database path is `/tmp/interviewmate.db`, which is ephemeral on Render and can be cleared when the service restarts or redeploys. Use a persistent disk and point `DATABASE_PATH` at its mount path if interview history must survive service replacement; keep a backup before changing the database path.

Background feedback uses a bounded in-process thread pool, which matches the single Gunicorn worker configured in `render.yaml`. Keep one worker for this lightweight task runner; use a shared queue and result store before scaling to multiple worker processes or instances.

## Dashboard additions

Signed-in users can view score trends, six-dimension rubric averages, practice activity, and a weakest-area recommendation at `/dashboard`. The dashboard offers per-account PDF exports at `/dashboard/report.pdf`; `/api/dashboard/analytics` returns the same analytics as JSON and requires authentication.
