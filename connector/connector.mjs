import {ServiceError} from './service-errors.mjs';
import {SessionVault} from './session-vault.mjs';
import os from 'node:os';
import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {ChatGPTAuth} from './chatgpt-auth.mjs';
import {BrowserPairing} from './browser-pairing.mjs';
import {configureProxy,activateProxy,proxyEnvironment} from './proxy-network.mjs';
import {ProxyManager,PROXY_TOKEN_HEADER,validateProxyInput} from './proxy-manager.mjs';
import {startLocalCodex} from './local-codex.mjs';
const VERSION='2.3.0';
const ROOT=path.dirname(fileURLToPath(import.meta.url));
export const EXTENSION_ID='blgciodjmkfpkkmkimjbhiecnjhbakpk';
export function isAllowedOrigin(origin,port=17655){return new Set(['https://baiyujing-start-tians.roundshrew.chatgpt.site','https://baiyujing-start-tians.tiansamsara.chatgpt.site','chrome-extension://'+EXTENSION_ID,'http://127.0.0.1:'+port,'http://localhost:'+port,'http://127.0.0.1:8766']).has(origin);}
export function createConnector({port=17655,upstreamPort=17653,fetcher=fetch,localControl=null,proxyManager=null,chatgptAuth=new ChatGPTAuth({port}),pairing=new BrowserPairing({port,vault:process.platform==='win32'?new SessionVault(path.join(process.env.LOCALAPPDATA||os.tmpdir(),'BaiyujingAI','browser-connections-'+port+'.dpapi')):null})}={}){
  let activeRequests=0;
  return http.createServer(async(req,res)=>{
    const send=(code,value)=>{if(res.destroyed||res.writableEnded)return;res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
    if(req.headers.host!=='127.0.0.1:'+port&&req.headers.host!=='localhost:'+port)return send(403,{error:'Host 不允许'});
    const origin=req.headers.origin;await pairing.ready;
    if(req.method==='GET'&&req.url.startsWith('/connect?')){
      if(origin||req.headers['sec-fetch-mode']!=='navigate'||req.headers['sec-fetch-dest']!=='document')return send(403,{error:'请在浏览器中打开本机连接确认页'});
      try{const html=pairing.begin(new URL(req.url,'http://127.0.0.1').searchParams);res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",'Referrer-Policy':'strict-origin','X-Content-Type-Options':'nosniff'});return res.end(html);}catch(e){return send(400,{error:e.message});}
    }
    if(req.method==='POST'&&req.url==='/connect/approve'){
      if(req.headers['sec-fetch-mode']!=='navigate'||req.headers['sec-fetch-dest']!=='document')return send(403,{error:'请通过本机连接确认按钮继续'});
      try{let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>4096)return send(413,{error:'连接请求过长'});}const target=pairing.approve(new URLSearchParams(raw),origin);if(target.startsWith('chrome-extension:')){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"});return res.end('<!doctype html><meta charset="utf-8"><title>白玉京 · 已确认连接</title><h1>已允许本机连接</h1><p>请返回白玉京标签页，官方登录页将自动打开。</p>');}res.writeHead(303,{Location:target,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});return res.end();}catch(e){
        const message=String(e.message).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
        res.writeHead(403,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});
        return res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>白玉京 · 请重新确认连接</title><h1>请重新发起本机连接</h1><p>'+message+'</p><p><a href="http://127.0.0.1:'+port+'/">返回白玉京重新登录</a></p></html>');
      }
    }
    if(req.method==='GET'&&req.url.startsWith('/auth/callback?')){
      if(origin||req.headers['sec-fetch-mode']!=='navigate'||req.headers['sec-fetch-dest']!=='document')return send(403,{error:'请在官方登录后跳回本机回调页'});
      if(proxyManager?.saving)return send(409,{error:'正在保存代理，请稍后刷新回调页面'});
      let message,returnURL='http://127.0.0.1:'+port+'/',success=false;activeRequests++;try{const result=await chatgptAuth.callback(new URL(req.url,'http://127.0.0.1').searchParams);returnURL=result.returnURL||returnURL;success=result.planEnabled;message=result.planEnabled?'ChatGPT 账号已连接，即将返回白玉京。获取模型并保存连接后即可问答。':'账号登录成功，但未授权使用 ChatGPT 套餐。请返回白玉京重新登录并确认套餐授权。';}catch(e){message=e.message;}finally{activeRequests--;}
      const escaped=message.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
      const escapedReturn=returnURL.replace(/&/g,'&amp;').replace(/"/g,'&quot;');
      const refresh=success&&/^https?:/.test(returnURL)?'<meta http-equiv="refresh" content="2;url='+escapedReturn+'">':'';
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});return res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8">'+refresh+'<title>白玉京 · ChatGPT 账号连接</title><h1>白玉京 · 账号连接</h1><p>'+escaped+'</p><p><a href="'+escapedReturn+'" rel="noreferrer">返回白玉京</a></p><p>此页不显示账号凭证。</p></html>');
    }
    if(origin&&!isAllowedOrigin(origin,port))return send(403,{error:'网页来源不允许'});
    if(origin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');}
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
    const siwcPaths=['/siwc/status','/siwc/models','/siwc/chat/completions','/siwc/auth/start','/siwc/auth/select','/siwc/auth/logout','/siwc/auth/retention','/siwc/pair/health','/siwc/pair/redeem'];
    const siwc=siwcPaths.includes(req.url);
    const api=(req.method==='GET'&&['/health','/v1/models'].includes(req.url))||(req.method==='POST'&&req.url==='/v1/chat/completions');
    if(req.method==='OPTIONS'){
      if(!origin||![...siwcPaths,'/health','/v1/models','/v1/chat/completions','/network/proxy','/local/status','/local/login/start'].includes(req.url))return send(403,{error:'预检被拒绝'});
      res.writeHead(204,{'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type'+(req.url==='/network/proxy'?', '+PROXY_TOKEN_HEADER:''),'Access-Control-Allow-Private-Network':'true'});return res.end();
    }
    if(['/local/status','/local/login/start'].includes(req.url)){
      if(!localControl)return send(503,{error:{message:'未找到可用的本地 Codex 桥接。请在 bridge.config.json 配置已有桥接目录。',action:'configure'}});
      if(!localControl.authorize(req.headers.authorization)&&!pairing.verify(req.headers.authorization,origin))return send(401,{error:{message:'请先填写本地连接密钥，再读取 Codex 账号与额度。',action:'configure'}});
      if(proxyManager?.saving)return send(409,{error:'正在应用代理，请稍后重试'});
      if(req.url==='/local/status'&&req.method!=='GET'||req.url==='/local/login/start'&&req.method!=='POST')return send(405,{error:'方法不允许'});
      activeRequests++;try{
        if(req.url==='/local/status')return send(200,await localControl.status());
        let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>1024)return send(413,{error:'请求过长'});}
        const payload=raw?JSON.parse(raw):{};return send(200,await localControl.login(payload.device===true));
      }catch(error){return send(error.status||502,{error:typeof error.toJSON==='function'?error.toJSON():{message:error.message}});}finally{activeRequests--;}
    }
    if(req.url==='/network/proxy'){
      // Same-origin GETs omit Origin. Other callers must be an explicit allowed
      // browser origin; a per-origin, expiring token protects JSON writes.
      const caller=origin||(req.headers['sec-fetch-site']==='same-origin'?'http://'+req.headers.host:null);
      if(!caller||!isAllowedOrigin(caller,port))return send(403,{error:'请从白玉京设置页面访问代理配置'});
      if(!proxyManager)return send(426,{error:'请更新并重启 1.6.2 或更高版本的本地连接层'});
      try{
        if(req.method==='GET')return send(200,await proxyManager.read(caller));
        if(req.method!=='POST')return send(405,{error:'方法不允许'});
        if(!proxyManager.verify(caller,req.headers[PROXY_TOKEN_HEADER.toLowerCase()]))return send(403,{error:'设置凭证已过期，请点击“读取设置”后重试'});
        if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return send(415,{error:'代理设置仅接受 JSON 请求'});
        if(activeRequests||proxyManager.saving)return send(409,{error:'模型请求或代理保存正在进行，请完成后重试'});
        let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>1024)return send(413,{error:'代理设置内容过长'});}
        let value;try{value=JSON.parse(raw);validateProxyInput(value);}catch{return send(400,{error:'请输入 1—65535 的整数端口，并选择代理开关'});}
        if(activeRequests||proxyManager.saving)return send(409,{error:'模型请求或代理保存正在进行，请完成后重试'});
        return send(200,await proxyManager.update(value));
      }catch{return send(500,{error:'代理设置保存或读取失败，请检查本地配置文件权限后重试'});}
    }
    if(api||siwc){
      const pairRequest=['/siwc/pair/health','/siwc/pair/redeem'].includes(req.url);
      const auth=req.headers.authorization;if(!pairRequest&&siwc&&!pairing.verify(auth,origin))return send(401,{error:'本机连接尚未确认或已过期，请重新点击 Continue with ChatGPT'});
      if(!siwc&&!/^Bearer [^\r\n]{1,512}$/.test(auth||''))return send(401,{error:'请填写已有 Codex 桥接的本地连接密钥'});
      if(proxyManager?.saving)return send(409,{error:'正在保存代理，请稍后重试'});
      const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),205000);res.on('close',()=>{if(!res.writableEnded)controller.abort();});
      activeRequests++;
      try{
        let body;
        if(req.method==='POST'){let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>12*1024*1024)return send(413,{error:'对话内容过长，请新建对话'});chunks.push(chunk);}body=Buffer.concat(chunks);}
        if(siwc){
          const expectedGet=['/siwc/status','/siwc/models','/siwc/pair/health'].includes(req.url);if(req.method!==(expectedGet?'GET':'POST'))return send(405,{error:'方法不允许'});
          const payload=body?.length?JSON.parse(body.toString('utf8')):{};
          if(req.url==='/siwc/pair/health')return send(200,{service:'baiyujing-browser-connector',version:VERSION,pairing:true,proxySettings:!!proxyManager});
          if(req.url==='/siwc/pair/redeem'){try{const result=pairing.redeem(payload,origin);await pairing.flush;return send(200,result);}catch(e){return send(403,{error:e.message});}}
          if(req.url==='/siwc/status')return send(200,await chatgptAuth.status());
          if(req.url==='/siwc/auth/start'){pairing.extend(auth,payload.rememberDays);await pairing.flush;return send(200,await chatgptAuth.start(payload.accountId,payload.returnURL,payload.rememberDays,payload.reauthorize===true));}
          if(req.url==='/siwc/auth/retention'){const result=await chatgptAuth.retention(payload.rememberDays);pairing.extend(auth,payload.rememberDays);await pairing.flush;return send(200,result);}
          if(req.url==='/siwc/auth/select')return send(200,await chatgptAuth.select(payload.accountId));
          if(req.url==='/siwc/auth/logout'){const result=await chatgptAuth.logout();await pairing.revoke(auth);return send(200,result);}
          if(req.url==='/siwc/models')return send(200,await chatgptAuth.models(controller.signal));
          if(req.url==='/siwc/chat/completions')return send(200,await chatgptAuth.answer(payload,controller.signal));
        }
        // Only a fixed loopback bridge is reachable. Do not forward Origin, cookies,
        // client-controlled destination headers or redirects to the existing bridge.
        const result=await fetcher('http://127.0.0.1:'+upstreamPort+req.url,{method:req.method,headers:{Authorization:auth,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},body,signal:controller.signal,redirect:'error'});
        const text=await result.text();if(res.destroyed||res.writableEnded)return;
        res.writeHead(result.status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(text);
      }catch(error){if(error instanceof ServiceError){send(error.status,{error:error.toJSON()});return;}send(controller.signal.aborted?504:502,{error:controller.signal.aborted?'连接等待超时或已取消':siwc?(String(error.message).startsWith('fetch failed')?'无法连接官方认证服务或已有桥接，请检查网络和 17653 服务':String(error.message).slice(0,300)):'未连接到已有 Codex 桥接，请先启动 17653 桥接服务'});}finally{clearTimeout(timer);activeRequests--;}
      return;
    }
    if(req.method!=='GET')return send(405,{error:'方法不允许'});
    try{
      const pathname=new URL(req.url,'http://127.0.0.1').pathname;
      const relative=decodeURIComponent(pathname==='/'?'/index.html':pathname);
      const base=path.join(ROOT,'www'),file=path.resolve(base,'.'+relative);
      if(!file.startsWith(base+path.sep))return send(403,{error:'路径不允许'});
      if(!(await stat(file)).isFile())return send(404,{error:'文件不存在'});
      const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.webp':'image/webp','.bcmap':'application/octet-stream','.ttf':'font/ttf','.pfb':'application/octet-stream','.wasm':'application/wasm'}[path.extname(file)];
      if(!mime)return send(404,{error:'文件不存在'});
      res.writeHead(200,{'Content-Type':mime,'Cache-Control':'no-cache',...(path.extname(file)==='.html'?{'Content-Security-Policy':"frame-ancestors 'none'; base-uri 'self'"}:{})});res.end(await readFile(file));
    }catch{send(404,{error:'文件不存在'});}
  });
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  let network=await configureProxy();
  Object.assign(process.env,proxyEnvironment(network));
  let local,localError;
  async function reloadLocal(){
    const previous=local;local=null;localError=null;
    if(process.env.BAIYUJING_BRIDGE_ROOT){try{local=await startLocalCodex(process.env.BAIYUJING_BRIDGE_ROOT);}catch(error){localError=error;console.error('本地 Codex 未就绪，请检查已有桥接安装。ChatGPT 账号模式仍可使用。');}}
    await previous?.close();
  }
  await reloadLocal();
  const proxyManager=new ProxyManager({apply:async settings=>{network.restore();network=activateProxy(settings);Object.assign(process.env,proxyEnvironment(settings));await reloadLocal();}});
  const fetcher=async(url,options)=>{if(localError)throw localError;if(!local)return fetch(url,options);return local.fetcher('http://127.0.0.1:'+local.port+new URL(url).pathname,options);};
  const localControl={authorize:auth=>local?.authorize(auth)===true,status:()=>{if(!local)throw new ServiceError('本地 Codex 尚未配置或启动失败。',{status:503});return local.account.status();},login:device=>{if(!local)throw new ServiceError('本地 Codex 尚未配置或启动失败。',{status:503});return local.account.login(device);}};
  const server=createConnector({fetcher,proxyManager,localControl});server.on('error',e=>{console.error(e.code==='EADDRINUSE'?'17655 端口已占用，请检查已有白玉京连接层。':e.message);local?.close();process.exitCode=1;});server.listen(17655,'127.0.0.1',()=>console.log('白玉京 AI 连接层 '+VERSION+' 已启动：http://127.0.0.1:17655。'+(network.enabled?'外部请求代理：'+network.url+'；本机桥接直连。':'代理已关闭。')+'可在 AI 连接设置中修改代理开关和端口。'));
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{server.closeAllConnections();server.close();await local?.close();process.exit();});
}

