# Dharashiv Foundation - Local PostgreSQL Setup Script
param (
    [string]$DbPassword = ""
)

$ErrorActionPreference = "Stop"

# 1. Locate psql.exe
$psqlPath = "C:\Program Files\PostgreSQL\19\bin\psql.exe"
if (-not (Test-Path $psqlPath)) {
    $found = Get-Command psql.exe -ErrorAction SilentlyContinue
    if ($found) {
        $psqlPath = $found.Source
    } else {
        Write-Error "Could not find psql.exe. Please verify PostgreSQL 19 installation."
        exit 1
    }
}
Write-Host "==> Using psql at: $psqlPath" -ForegroundColor Cyan

# 2. Get password if not provided
if (-not $DbPassword) {
    if ($env:PGPASSWORD) {
        $DbPassword = $env:PGPASSWORD
    } else {
        $DbPassword = Read-Host -Prompt "Enter password for PostgreSQL user 'postgres'"
    }
}
$env:PGPASSWORD = $DbPassword

# 3. Test connection to PostgreSQL server
Write-Host "==> Testing connection to PostgreSQL server on 127.0.0.1:5432..." -ForegroundColor Cyan
try {
    & $psqlPath -U postgres -h 127.0.0.1 -p 5432 -c "SELECT 1;" | Out-Null
    Write-Host "==> Connection successful!" -ForegroundColor Green
} catch {
    Write-Error "Failed to connect to PostgreSQL. Please verify your password and that PostgreSQL service is running."
    exit 1
}

# 4. Create database if it doesn't already exist
Write-Host "==> Checking if database 'dharashiv_foundation' exists..." -ForegroundColor Cyan
$dbExists = & $psqlPath -U postgres -h 127.0.0.1 -p 5432 -tAc "SELECT 1 FROM pg_database WHERE datname='dharashiv_foundation';"
$dbExistsStr = if ($dbExists) { "$dbExists".Trim() } else { "" }

if ($dbExistsStr -ne "1") {
    Write-Host "==> Creating database 'dharashiv_foundation'..." -ForegroundColor Cyan
    & $psqlPath -U postgres -h 127.0.0.1 -p 5432 -c "CREATE DATABASE dharashiv_foundation;"
    Write-Host "==> Database created successfully." -ForegroundColor Green
} else {
    Write-Host "==> Database 'dharashiv_foundation' already exists." -ForegroundColor Yellow
}

# 5. Apply migrations in order
$migrations = @(
    "server/src/db/migrations/001_initial_schema.sql",
    "server/src/db/migrations/002_member_connections.sql",
    "server/src/db/migrations/003_platform_upgrade.sql",
    "server/src/db/migrations/004_event_and_job_application_details.sql",
    "server/src/db/migrations/005_recommendation_indexes.sql",
    "server/src/db/migrations/006_compliance_and_audit.sql",
    "server/src/db/migrations/007_account_deletion_and_indexes.sql"
)

foreach ($mig in $migrations) {
    Write-Host "==> Applying migration: $mig..." -ForegroundColor Cyan
    & $psqlPath -U postgres -h 127.0.0.1 -p 5432 -d dharashiv_foundation -v ON_ERROR_STOP=1 -f $mig
}
Write-Host "==> All migrations applied successfully!" -ForegroundColor Green

# 6. Seed initial business categories
Write-Host "==> Seeding initial business categories..." -ForegroundColor Cyan
$seedSql = @"
INSERT INTO business_categories (name) VALUES
    ('Retail & Trading'),
    ('Manufacturing'),
    ('Agriculture & Allied'),
    ('Food & Beverage'),
    ('Construction & Infrastructure'),
    ('Technology & IT'),
    ('Healthcare'),
    ('Education'),
    ('Finance & Accounting'),
    ('Professional Services'),
    ('Transport & Logistics'),
    ('Hospitality & Tourism'),
    ('Real Estate'),
    ('Media & Creative'),
    ('Textile & Garments'),
    ('Beauty & Wellness'),
    ('Automobile'),
    ('Energy'),
    ('Social / NGO'),
    ('Other')
ON CONFLICT (name) DO NOTHING;
"@

& $psqlPath -U postgres -h 127.0.0.1 -p 5432 -d dharashiv_foundation -c $seedSql
Write-Host "==> Initial categories seeded successfully." -ForegroundColor Green

# 7. Ensure storage directory exists
$storageDir = Join-Path (Get-Location) "server\storage"
if (-not (Test-Path $storageDir)) {
    New-Item -ItemType Directory -Path $storageDir | Out-Null
    Write-Host "==> Created local storage directory at: $storageDir" -ForegroundColor Cyan
}

Write-Host "`n=======================================================" -ForegroundColor Green
Write-Host "   PostgreSQL Setup Completed Successfully!           " -ForegroundColor Green
Write-Host "=======================================================" -ForegroundColor Green
