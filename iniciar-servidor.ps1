param(
  [int]$Port = 8787
)

$Root = $PSScriptRoot
$Listener = New-Object System.Net.HttpListener
$Prefix = "http://localhost:$Port/"
$Listener.Prefixes.Add($Prefix)
$Listener.Start()

Write-Host "Servidor MES iniciado em $Prefix"
Write-Host "Pressione Ctrl+C para encerrar."

$MimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".svg"  = "image/svg+xml"
  ".png"  = "image/png"
  ".csv"  = "text/csv; charset=utf-8"
}

try {
  while ($Listener.IsListening) {
    $Context = $Listener.GetContext()
    $ReqPath = $Context.Request.Url.AbsolutePath
    if ($ReqPath -eq "/") { $ReqPath = "/index.html" }

    $RelPath = $ReqPath.TrimStart("/").Replace("/", "\")
    $FilePath = Join-Path $Root $RelPath
    $FullRoot = [System.IO.Path]::GetFullPath($Root)
    $FullFile = [System.IO.Path]::GetFullPath($FilePath)

    if (-not $FullFile.StartsWith($FullRoot) -or -not (Test-Path $FullFile -PathType Leaf)) {
      $Context.Response.StatusCode = 404
      $Context.Response.Close()
      continue
    }

    $Ext = [System.IO.Path]::GetExtension($FullFile).ToLowerInvariant()
    $ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { "application/octet-stream" }
    $Bytes = [System.IO.File]::ReadAllBytes($FullFile)
    $Context.Response.ContentType = $ContentType
    $Context.Response.ContentLength64 = $Bytes.Length
    $Context.Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
    $Context.Response.Close()
  }
} finally {
  $Listener.Stop()
}
