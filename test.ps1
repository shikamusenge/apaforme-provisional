try {
  $r = Invoke-WebRequest -Uri 'http://localhost:4100/api/pc/course/lesson/load-signs/exam/practice' -Headers @{Authorization='Bearer invalid'} -UseBasicParsing -ErrorAction Stop
  Write-Output $r.Content
} catch {
  $resp = $_.Exception.Response
  $stream = $resp.GetResponseStream()
  $reader = New-Object System.IO.StreamReader($stream)
  Write-Output $reader.ReadToEnd()
}
