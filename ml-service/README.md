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

## Operational data flow

GhostTrace, EdgeArmor, AgentWatch and ROCShield run their deterministic checks on incoming telemetry, security events and remote commands. If a model is active for that vessel, the backend sends the same normalized feature snapshot to this service for inference. The prediction and model provenance are saved with the detection record; the normal module workflow creates any alert, incident, audit entry or dashboard event. If this service is unavailable, the deterministic checks remain active.

Each new module event also creates an unlabelled ML observation in MongoDB. Analysts review and label observations as `NORMAL` or `ANOMALOUS` in ML Training Lab. `Reviewed observations` training requires at least 100 labels and 20 of each class. The newest 25% by time form the untouched holdout period; both periods need both classes. The model card and training run retain whether any input came from the simulator. A detector's own verdict is never used as its training label.

For reviewed GhostTrace training, LSTM windows contain earlier observations from the same vessel. Live inference sends the latest seven stored observations plus the current sample. Short histories are padded with the earliest available sample. Generated simulation training still uses synthetic sequence windows and remains marked simulated.

For EdgeArmor, `sensorNode.linkQuality` (0–100) is the device link signal. `gpsSignal` is only a GPS receiver signal and is not used as device link quality. The simulator supplies a link-quality value; physical devices may send this field later.
