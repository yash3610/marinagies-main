$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path $PSScriptRoot -Parent
$backendEnvPath = Join-Path $repoRoot 'backend/.env'
$composePath = Join-Path $repoRoot 'docker-compose.ml.yml'

if (-not (Test-Path $backendEnvPath)) { throw 'backend/.env is missing. Create it from backend/.env.example first.' }
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Docker Desktop is required. Install and start it first.' }

$content = [System.IO.File]::ReadAllText($backendEnvPath)
$keyMatch = [regex]::Match($content, '(?m)^ML_SERVICE_KEY=(.*)$')
$key = if ($keyMatch.Success) { $keyMatch.Groups[1].Value.Trim().Trim('"') } else { '' }
if ($key.Length -lt 32) {
    $bytes = New-Object byte[] 32
    $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $generator.GetBytes($bytes) } finally { $generator.Dispose() }
    $key = ([System.BitConverter]::ToString($bytes)) -replace '-', ''
    if ($keyMatch.Success) {
        $content = [regex]::Replace($content, '(?m)^ML_SERVICE_KEY=.*$', "ML_SERVICE_KEY=$key")
    } else {
        $content = $content.TrimEnd() + [Environment]::NewLine + "ML_SERVICE_KEY=$key" + [Environment]::NewLine
    }
}
if ($content -match '(?m)^ML_SERVICE_URL=') {
    $content = [regex]::Replace($content, '(?m)^ML_SERVICE_URL=.*$', 'ML_SERVICE_URL=http://127.0.0.1:8000')
} else {
    $content = $content.TrimEnd() + [Environment]::NewLine + 'ML_SERVICE_URL=http://127.0.0.1:8000' + [Environment]::NewLine
}
[System.IO.File]::WriteAllText($backendEnvPath, $content)

$env:ML_SERVICE_KEY = $key
docker compose --project-directory $repoRoot -f $composePath up --build -d
if ($LASTEXITCODE -ne 0) { throw 'Docker could not start the Python ML service.' }

for ($attempt = 0; $attempt -lt 30; $attempt++) {
    try {
        $health = Invoke-RestMethod -Uri 'http://127.0.0.1:8000/health' -TimeoutSec 2
        if ($health.status -eq 'ok') {
            Write-Host 'MarineAegis Python ML service is ready at http://127.0.0.1:8000'
            Write-Host 'Restart the Node backend if it was already running so it reads ML_SERVICE_KEY.'
            exit 0
        }
    } catch { Start-Sleep -Seconds 2 }
}
throw 'Python ML container started but its health endpoint did not become ready. Run docker compose -f docker-compose.ml.yml logs ml-service.'
