<#
.SYNOPSIS
  Exports a full JSON backup of the Moonlit Violet Vault Supabase database.

.DESCRIPTION
  Reads SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_KEY from
  the repository's .env file, paginates every row from `public.franchises` and
  `public.media_items` (movies, TV series, books, and recipes) via the Supabase
  PostgREST API, and writes a lossless UTF-8 JSON snapshot to:

    backups/moonlit-violet-vault-backup-YYYY-MM-DD.json

  The `backups/` directory is git-ignored so personal data is never committed.

.EXAMPLE
  npm run backup

.EXAMPLE
  .\scripts\backup-supabase.ps1

.NOTES
  - Uses the service role key so Row Level Security (RLS) is bypassed cleanly.
  - Sends a non-browser User-Agent header as required by Supabase `sb_secret_*` keys.
  - Preserves raw JSON from PostgREST to avoid PowerShell's ConvertTo-Json depth limits.
#>

$ErrorActionPreference = 'Stop'

# Resolve project root from scripts/backup-supabase.ps1
$workspaceDir = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $workspaceDir '.env'

if (-not (Test-Path $envPath)) {
  Write-Error "Missing .env file at $envPath"
  exit 1
}

# Parse .env key=value pairs without printing any secret values
$envVars = @{}
foreach ($rawLine in Get-Content -Path $envPath -Encoding UTF8) {
  $line = $rawLine.Trim()
  if (-not $line -or $line.StartsWith('#')) { continue }
  $idx = $line.IndexOf('=')
  if ($idx -lt 1) { continue }
  $key = $line.Substring(0, $idx).Trim()
  $val = $line.Substring($idx + 1).Trim()
  if (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'"))) {
    $val = $val.Substring(1, $val.Length - 2)
  }
  $envVars[$key] = $val
}

$supabaseUrl = if ($envVars['SUPABASE_URL']) { $envVars['SUPABASE_URL'] } else { $envVars['NEXT_PUBLIC_SUPABASE_URL'] }
$serviceKey = if ($envVars['SUPABASE_SERVICE_KEY']) { $envVars['SUPABASE_SERVICE_KEY'] } else { $envVars['SUPABASE_SERVICE_ROLE_KEY'] }

if (-not $supabaseUrl -or -not $serviceKey) {
  Write-Error 'Missing SUPABASE_URL or SUPABASE_SERVICE_KEY in .env'
  exit 1
}

$supabaseUrl = $supabaseUrl.TrimEnd('/')
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

<#
.SYNOPSIS
  Fetches all rows from a Supabase table as a single lossless JSON array string.

.PARAMETER TableName
  The public schema table name to export (e.g. 'media_items', 'franchises').

.PARAMETER PageSize
  Number of rows fetched per PostgREST request (default: 500, safely under PostgREST's 1000-row cap).
#>
function Fetch-TableRawJson {
  param(
    [string]$TableName,
    [int]$PageSize = 500
  )

  $offset = 0
  $chunks = New-Object System.Collections.Generic.List[string]
  $totalCount = -1
  $fetchedCount = 0

  while ($true) {
    $uri = "$supabaseUrl/rest/v1/$TableName`?select=*&order=id.asc&limit=$PageSize&offset=$offset"
    $headers = @{
      'apikey' = $serviceKey
      'Prefer' = 'count=exact'
      'Accept' = 'application/json'
    }
    # Legacy JWT service_role keys require Authorization: Bearer; sb_secret_* keys use apikey only
    if ($serviceKey.StartsWith('eyJ')) {
      $headers['Authorization'] = "Bearer $serviceKey"
    }

    $resp = Invoke-WebRequest -Uri $uri -Headers $headers -UserAgent 'supabase-backup-script/1.0' -Method Get -UseBasicParsing
    $contentRange = $resp.Headers['Content-Range']
    if ($contentRange -match '/(\d+)$') {
      $totalCount = [int]$Matches[1]
    }

    # Decode response bytes explicitly as UTF-8 to preserve international titles/notes
    $rawStream = $resp.RawContentStream
    $rawStream.Position = 0
    $reader = New-Object System.IO.StreamReader($rawStream, [System.Text.Encoding]::UTF8)
    $body = $reader.ReadToEnd().Trim()
    $reader.Dispose()

    if ($body -eq '[]' -or $body.Length -le 2) { break }

    # Strip outer [ and ] so pages can be joined into one JSON array without re-serializing
    $inner = $body.Substring(1, $body.Length - 2).Trim()
    if ($inner.Length -gt 0) { $chunks.Add($inner) }

    if ($contentRange -match '^(\d+)-(\d+)/(\d+)$') {
      $pageCount = ([int]$Matches[2] - [int]$Matches[1]) + 1
      $fetchedCount += $pageCount
      if ($fetchedCount -ge $totalCount -or $pageCount -lt $PageSize) { break }
    } else {
      break
    }

    $offset += $PageSize
  }

  return [PSCustomObject]@{
    JsonArray     = '[' + ($chunks -join ',') + ']'
    FetchedCount  = $fetchedCount
    ExpectedCount = $totalCount
  }
}

# Export all tables
Write-Host 'Exporting franchises and media_items from Supabase...'
$franchises = Fetch-TableRawJson -TableName 'franchises'
$mediaItems = Fetch-TableRawJson -TableName 'media_items'

$exportedAt = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
$dateStamp = (Get-Date).ToUniversalTime().ToString('yyyy-MM-dd')

$backupDir = Join-Path $workspaceDir 'backups'
if (-not (Test-Path $backupDir)) {
  New-Item -ItemType Directory -Path $backupDir | Out-Null
}

# Stream assembled JSON directly to disk (UTF-8 without BOM)
$outPath = Join-Path $backupDir "moonlit-violet-vault-backup-$dateStamp.json"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$writer = New-Object System.IO.StreamWriter($outPath, $false, $utf8NoBom)
try {
  $writer.Write('{"meta":{"project":"moonlit-violet-vault","exported_at":"')
  $writer.Write($exportedAt)
  $writer.Write('","tables":{"media_items":')
  $writer.Write($mediaItems.FetchedCount)
  $writer.Write(',"franchises":')
  $writer.Write($franchises.FetchedCount)
  $writer.Write('}},"franchises":')
  $writer.Write($franchises.JsonArray)
  $writer.Write(',"media_items":')
  $writer.Write($mediaItems.JsonArray)
  $writer.Write('}')
} finally {
  $writer.Dispose()
}

$sizeMB = [Math]::Round((Get-Item $outPath).Length / 1MB, 2)
Write-Host "Backup saved: $outPath ($sizeMB MB)"
Write-Host "  media_items: $($mediaItems.FetchedCount)/$($mediaItems.ExpectedCount)"
Write-Host "  franchises:  $($franchises.FetchedCount)/$($franchises.ExpectedCount)"
