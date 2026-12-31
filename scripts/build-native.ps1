$ErrorActionPreference = 'Stop'
$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$refDir = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\WPF"
$speechDll = Get-ChildItem "C:\Windows\Microsoft.NET\assembly\GAC_MSIL\System.Speech" -Recurse -Filter "System.Speech.dll" | Select-Object -First 1 -ExpandProperty FullName

& $csc /nologo /optimize+ /target:exe /out:"F:\kima-desktop\electron\native\kima-control.exe" `
  /r:System.Drawing.dll `
  /r:System.Windows.Forms.dll `
  /r:"$speechDll" `
  /r:"$refDir\UIAutomationClient.dll" `
  /r:"$refDir\UIAutomationTypes.dll" `
  /r:"$refDir\WindowsBase.dll" `
  "F:\kima-desktop\electron\native\KimaControl.cs"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Output "Native helper built: F:\kima-desktop\electron\native\kima-control.exe"
