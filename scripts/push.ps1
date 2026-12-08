param(
    [string]$Message = "",
    [string]$RemoteUrl = ""
)

$ErrorActionPreference = "Stop"

# 1. Verify JS syntax before committing
if (Test-Path "src/main.js") {
    Write-Host "Checking src/main.js syntax..." -ForegroundColor Cyan
    node --check src/main.js
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Syntax check failed. Fix errors before pushing."
        exit 1
    }
}

# 2. Ensure git repo exists
if (-not (Test-Path ".git")) {
    git init -b main
}

# 3. Ensure origin remote is configured
$origin = git remote get-url origin 2>$null
if (-not $origin) {
    if (-not $RemoteUrl) {
        $RemoteUrl = Read-Host "Enter GitHub repository URL (e.g. https://github.com/<user>/<repo>.git)"
    }
    if (-not $RemoteUrl) {
        Write-Error "No GitHub remote URL provided. Aborting push."
        exit 1
    }
    git remote add origin $RemoteUrl
    Write-Host "Added remote origin: $RemoteUrl" -ForegroundColor Green
}

# 4. Stage and commit if there are changes
git add -A
$status = git status --porcelain
if ($status) {
    if (-not $Message) {
        $timestamp = Get-Date -Format "yyyy-MM-dd HH:mm"
        $Message = "Update game ($timestamp)"
    }
    git commit -m $Message
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} else {
    Write-Host "Working tree clean. Pushing existing commits..." -ForegroundColor Yellow
}

# 5. Push to GitHub
$branch = git rev-parse --abbrev-ref HEAD
Write-Host "Pushing branch '$branch' to origin..." -ForegroundColor Cyan
git push -u origin $branch
if ($LASTEXITCODE -eq 0) {
    Write-Host "Push to GitHub succeeded!" -ForegroundColor Green
}

