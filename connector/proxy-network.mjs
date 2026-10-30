import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

export function proxySettings(config){
  if(config?.enabled===false)return {enabled:false};
  const url=new URL(config?.url||'http://127.0.0.1:7897');
  if(url.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('代理必须是本机 HTTP 代理地址，例如 http://127.0.0.1:7897');
  return {enabled:true,url:url.origin,noProxy:'localhost,127.0.0.1,::1,[::1]'};
}
export async function configureProxy(configPath=new URL('./proxy.config.json',import.meta.url)){
  const settings=proxySettings(JSON.parse(await readFile(configPath,'utf8')));
  if(!settings.enabled)return {...settings,restore:()=>{}};
  if(typeof http.setGlobalProxyFromEnv!=='function')throw Error('代理模式需要 Node.js 24.19 或更高版本，请更新 Node.js 后重试');
  const env={http_proxy:settings.url,https_proxy:settings.url,no_proxy:settings.noProxy};
  const restore=http.setGlobalProxyFromEnv(env);
  return {...settings,restore};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{const settings=await configureProxy();console.log(JSON.stringify({enabled:settings.enabled,url:settings.url||''}));settings.restore();}catch(error){console.error(error.message);process.exitCode=1;}
}
