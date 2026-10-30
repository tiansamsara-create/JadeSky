param([string]$BridgeRoot)
$ErrorActionPreference='Stop'
if(-not $BridgeRoot){
  $bridgeConfigPath=Join-Path $PSScriptRoot 'bridge.config.json'
  if(Test-Path -LiteralPath $bridgeConfigPath){
    $savedBridge=Get-Content -LiteralPath $bridgeConfigPath -Raw | ConvertFrom-Json
    if($savedBridge.root -and (Test-Path -LiteralPath (Join-Path $savedBridge.root 'bridge.mjs'))){$BridgeRoot=$savedBridge.root}
  }
}
if(-not $BridgeRoot){
  $registered=(Get-ItemProperty -LiteralPath 'HKCU:\Software\Classes\byj-codex\shell\open\command' -ErrorAction SilentlyContinue).'(default)'
  if($registered -match '-File\s+"([^"]+)"'){$BridgeRoot=Split-Path -Parent $Matches[1]}
}
$nodeBinary=$null
if($BridgeRoot -and (Test-Path -LiteralPath (Join-Path $BridgeRoot 'start-bridge.ps1'))){
  try{
    $runtime=Get-Content -LiteralPath (Join-Path $BridgeRoot '.bridge-work/launcher.json') -Raw | ConvertFrom-Json
    if(Test-Path -LiteralPath $runtime.node){$nodeBinary=$runtime.node}
  }catch{Write-Warning '已有 Codex 桥接未启动，ChatGPT 账号登录仍可使用。'}
}
if(-not $nodeBinary){$command=Get-Command node.exe -ErrorAction SilentlyContinue;if($command){$nodeBinary=$command.Source}}
if(-not $nodeBinary){
  $runtimeRoot=Join-Path $env:LOCALAPPDATA 'OpenAI\Codex\runtimes\cua_node'
  foreach($folder in @(Get-ChildItem -LiteralPath $runtimeRoot -Directory -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending)){
    $candidate=Join-Path $folder.FullName 'bin\node.exe';if(Test-Path -LiteralPath $candidate){$nodeBinary=$candidate;break}
  }
}
if(-not $nodeBinary){throw '请先安装 Node.js 24.19 或更高版本，再启动本地连接。ChatGPT 登录不需要安装 Codex 桥接。'}
# Only child processes inherit these settings. Windows system proxy is unchanged.
$proxyProbe=& $nodeBinary (Join-Path $PSScriptRoot 'proxy-network.mjs')
if($LASTEXITCODE -ne 0){throw '代理配置检查失败，请检查 proxy.config.json 和 Node.js 版本。'}
$proxyConfig=$proxyProbe | ConvertFrom-Json
if($proxyConfig.enabled){
  $env:HTTP_PROXY=$proxyConfig.url; $env:HTTPS_PROXY=$proxyConfig.url; $env:ALL_PROXY=$proxyConfig.url
  $env:http_proxy=$proxyConfig.url; $env:https_proxy=$proxyConfig.url; $env:all_proxy=$proxyConfig.url
  $env:NO_PROXY='localhost,127.0.0.1,::1,[::1]'; $env:no_proxy=$env:NO_PROXY
  $env:NODE_USE_ENV_PROXY='1'
  Write-Host ('本地 AI 代理：'+$proxyConfig.url+'；本机连接直连。')
}
if($BridgeRoot -and (Test-Path -LiteralPath (Join-Path $BridgeRoot 'bridge.mjs'))){
  $env:BAIYUJING_BRIDGE_ROOT=(Resolve-Path -LiteralPath $BridgeRoot).Path
  # The connector starts its own bridge pool with the selected proxy environment.
  # The existing 17653 service remains available for its setup page and clients.
}
Write-Host '正在启动白玉京网页 AI 连接层。保持此窗口运行，关闭窗口即可停止。'
& $nodeBinary (Join-Path $PSScriptRoot 'connector.mjs')
