# MarineAegis Python ML service

This private FastAPI service trains and serves the specialized GhostTrace, AgentWatch, EdgeArmor and ROCShield models. The Node backend remains the only browser-facing API and owns authentication, RBAC, audit logs, MongoDB metadata and vessel deployment state.

## Run with Docker

On Windows, start Docker Desktop, then run this from the repository root:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File ml-service/start.ps1
```

The script creates a random `ML_SERVICE_KEY` in the ignored `backend/.env` if needed, sets `ML_SERVICE_URL=http://127.0.0.1:8000`, builds the image, starts the container, and checks `/health`. Restart the Node backend after the first run so it reads the new key. Then choose **Python specialized** in ML Training Lab. Model artifacts persist in the Docker volume. Keep the Python service bound to loopback; do not expose port 8000 publicly.

To inspect or stop it:

```powershell
docker compose --env-file backend/.env -f docker-compose.ml.yml ps
docker compose --env-file backend/.env -f docker-compose.ml.yml logs ml-service
docker compose --env-file backend/.env -f docker-compose.ml.yml down
```

## Local Python environment

```powershell
py -3.12 -m venv ml-service/.venv
ml-service/.venv/Scripts/python -m pip install -r ml-service/requirements-dev.txt
$env:ML_SERVICE_KEY="same-secret-as-backend-env-at-least-32-characters"
ml-service/.venv/Scripts/python -m uvicorn app.main:app --app-dir ml-service --port 8000
```

Windows Application Control may block locally installed Python native libraries. If that happens, use Docker. Local Python setup does not generate or synchronize the service key for you.

Artifacts are intentionally ignored by Git. Dataset and artifact hashes, evaluation metrics, model cards and deployment versions are stored by the Node backend in MongoDB.
