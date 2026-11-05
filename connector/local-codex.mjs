import {resolveCodexBinary} from './codex-runtime.mjs';
import {CodexAccount} from './codex-account.mjs';
import {timingSafeEqual} from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

// Reuse the installed bridge in this process, so its new Codex workers inherit
// this launcher's proxy. The user's existing bridge keeps serving its clients.
export async function startLocalCodex(bridgeRoot){
  const root=path.resolve(bridgeRoot),runtime=JSON.parse((await readFile(path.join(root,'.bridge-work','launcher.json'),'utf8')).replace(/^\uFEFF/,''));
  const token=(await readFile(path.join(root,'.bridge-token'),'utf8')).trim();
  if(!/^[a-f0-9]{64}$/.test(token)||!path.isAbsolute(runtime.codex||''))throw Error('已有 Codex 桥接配置无效');
  const binary=await resolveCodexBinary(runtime.codex);
  const {createBridge}=await import(pathToFileURL(path.join(root,'bridge.mjs')).href);
  const server=createBridge({token,binary,cwd:path.join(root,'.bridge-work')});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const port=server.address().port;
  const fetcher=(url,options={})=>new Promise((resolve,reject)=>{
    const target=new URL(url);if(target.hostname!=='127.0.0.1'||target.port!==String(port))return reject(Error('本地桥接目标不允许'));
    const request=http.request(target,{method:options.method,signal:options.signal,agent:false,headers:{...options.headers,Host:'127.0.0.1:17653'}},response=>{
      const chunks=[];response.on('data',chunk=>chunks.push(chunk));response.on('error',reject);response.on('end',()=>resolve(new Response(Buffer.concat(chunks),{status:response.statusCode,headers:{'Content-Type':'application/json'}})));
    });request.on('error',reject);if(options.body)request.write(options.body);request.end();
  });
  const account=new CodexAccount({binary,cwd:path.join(root,'.bridge-work')});
  const authorize=auth=>{const actual=Buffer.from(auth||''),expected=Buffer.from('Bearer '+token);return actual.length===expected.length&&timingSafeEqual(actual,expected);};
  return {port,fetcher,account,authorize,close:()=>{account.close();server.closeAllConnections();return new Promise(resolve=>server.close(resolve));}};
}
