# Deploy TadbirHub to Cloudflare Pages (project "tadbirhub").
# Publishes only committed web files (git HEAD), never local-only files such as
# supabase/.test-accounts.local.md or modules/.
# First time: npx wrangler@4.171.0 login
# Usage:      powershell -ExecutionPolicy Bypass -File scripts\deploy-cloudflare.ps1
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$project = 'tadbirhub'
$web = @('index.html', 'landing.html', 'guru.html', 'assets', 'css', 'js', 'ppki')

Set-Location $repo
if (git status --porcelain -- $web) { Write-Warning 'Uncommitted changes in web files are NOT deployed (only HEAD is).' }

$tmp = Join-Path $env:TEMP "tadbirhub-deploy-$(Get-Date -Format yyyyMMddHHmmss)"
$zip = "$tmp.zip"
git archive --format=zip -o $zip HEAD -- $web
if ($LASTEXITCODE) { throw 'git archive failed' }
Expand-Archive $zip -DestinationPath $tmp
Remove-Item $zip

try {
  $sha = git rev-parse --short HEAD
  npx -y wrangler@4.171.0 pages deploy $tmp --project-name $project --branch main --commit-hash $sha --commit-dirty=false
  if ($LASTEXITCODE) { throw 'wrangler deploy failed' }
} finally {
  Remove-Item $tmp -Recurse -Force
}
