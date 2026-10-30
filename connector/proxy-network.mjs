import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

export function proxySettings(config){
  const url=new URL(config?.url||'http://127.0.0.1:7897');
  if(url.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('代理必须是本机 HTTP 代理地址，例如 http://127.0.0.1:7897');
  return {enabled:config?.enabled!==false,url:url.origin,port:Number(url.port||80),noProxy:'localhost,127.0.0.1,::1,[::1]'};
}
export function proxyEnvironment(settings){const url=settings.enabled?settings.url:'';return {HTTP_PROXY:url,HTTPS_PROXY:url,ALL_PROXY:url,http_proxy:url,https_proxy:url,all_proxy:url,NO_PROXY:settings.noProxy,no_proxy:settings.noProxy,NODE_USE_ENV_PROXY:'1'};}
export function activateProxy(settings){
  if(typeof http.setGlobalProxyFromEnv!=='function')throw Error('代理模式需要 Node.js 24.19 或更高版本，请更新 Node.js 后重试');
  const env=proxyEnvironment(settings),restore=http.setGlobalProxyFromEnv(env);
  return {...settings,restore};
}
export async function configureProxy(configPath=new URL('./proxy.config.json',import.meta.url)){
  return activateProxy(proxySettings(JSON.parse((await readFile(configPath,'utf8')).replace(/^\uFEFF/,''))));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{const settings=await configureProxy();console.log(JSON.stringify({enabled:settings.enabled,url:settings.url||''}));settings.restore();}catch(error){console.error(error.message);process.exitCode=1;}
}
