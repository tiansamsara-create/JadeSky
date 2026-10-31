import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {once} from 'node:events';
import {ProxyManager,validateProxyInput,PROXY_TOKEN_HEADER} from '../connector/proxy-manager.mjs';
import {proxyEnvironment,activateProxy} from '../connector/proxy-network.mjs';
import {createConnector} from '../connector/connector.mjs';
import {ProxySettingsClient,proxySettingsURL,validateProxyForm} from '../web/proxy-settings.mjs';

async function fixture(){const dir=await mkdtemp(path.resolve('work/proxy-settings-'));const file=path.join(dir,'proxy.json');await writeFile(file,JSON.stringify({enabled:true,url:'http://127.0.0.1:7897'}));return {dir,file,close:()=>rm(dir,{recursive:true,force:true})};}
test('代理端口边界、关闭后保留端口及前端输入校验',()=>{
  for(const port of [1,80,7897,65535])assert.equal(validateProxyInput({enabled:false,port}).port,port);
  for(const port of [0,-1,65536,1.5,'7897',null])assert.throws(()=>validateProxyInput({enabled:true,port}));
  assert.throws(()=>validateProxyInput({enabled:'false',port:7897}));
  for(const port of ['', ' ',0,65536,'1.2'])assert.throws(()=>validateProxyForm(true,port));
  assert.deepEqual(validateProxyForm(false,'7899'),{enabled:false,port:7899});
  assert.equal(proxyEnvironment(validateProxyInput({enabled:false,port:7899})).HTTPS_PROXY,'');
});
test('代理配置关闭和更改端口在新实例恢复，应用失败则回滚磁盘与状态',async()=>{
  const f=await fixture();let fail=false;const applied=[];
  try{const manager=new ProxyManager({configPath:f.file,apply:async value=>{applied.push(value.port);if(fail&&value.port===12345)throw Error('apply failed');}});
    await manager.update({enabled:false,port:7899});const reopened=new ProxyManager({configPath:f.file});assert.equal((await reopened.read('local')).enabled,false);assert.equal((await reopened.read('local')).port,7899);
    fail=true;await assert.rejects(manager.update({enabled:true,port:12345}),/apply failed/);assert.equal((await manager.read('local')).port,7899);assert.equal(JSON.parse(await readFile(f.file,'utf8')).enabled,false);assert.deepEqual(applied,[7899,12345,7899]);
  }finally{await f.close();}
});
test('代理写入要求允许的来源、按来源绑定的 CSRF、JSON 与有效端口；不需要 GPT 登录',async()=>{
  const f=await fixture(),port=17671,origin='http://127.0.0.1:'+port;let now=Date.now(),applied=0;
  const manager=new ProxyManager({configPath:f.file,now:()=>now,apply:async()=>{applied++;}}),server=createConnector({port,proxyManager:manager});server.listen(port,'127.0.0.1');await once(server,'listening');
  try{
    assert.equal((await fetch(origin+'/network/proxy')).status,403);
    assert.equal((await fetch(origin+'/network/proxy',{headers:{Origin:'https://evil.example'}})).status,403);
    const read=await fetch(origin+'/network/proxy',{headers:{Origin:origin}}),settings=await read.json();assert.equal(read.headers.get('cache-control'),'no-store');assert.equal(settings.port,7897);
    const post=(body,{token=settings.csrfToken,caller=origin,type='application/json'}={})=>fetch(origin+'/network/proxy',{method:'POST',headers:{Origin:caller,[PROXY_TOKEN_HEADER]:token,'Content-Type':type},body:JSON.stringify(body)});
    assert.equal((await post({enabled:false,port:7899},{token:'bad'})).status,403);
    assert.equal((await post({enabled:false,port:7899},{caller:'http://localhost:'+port})).status,403);
    assert.equal((await post({enabled:false,port:7899},{type:'text/plain'})).status,415);
    assert.equal((await post({enabled:true,port:65536})).status,400);
    assert.equal(applied,0);
    const saved=await post({enabled:false,port:7899});assert.equal(saved.status,200);assert.equal((await saved.json()).port,7899);assert.equal(applied,1);
    now+=900001;assert.equal((await post({enabled:true,port:7899})).status,403);
    const preflight=await fetch(origin+'/network/proxy',{method:'OPTIONS',headers:{Origin:origin}});assert.equal(preflight.status,204);assert(preflight.headers.get('access-control-allow-headers').includes(PROXY_TOKEN_HEADER));
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r));await f.close();}
});
test('模型回答中拒绝更改；代理应用中拒绝新模型请求和并发保存',async()=>{
  const f=await fixture(),port=17672,origin='http://127.0.0.1:'+port;let releaseAnswer,releaseApply;
  const answerStarted=new Promise(resolve=>releaseAnswer=resolve),applyStarted=new Promise(resolve=>releaseApply=resolve);
  let signalAnswer,signalApply;const answerReady=new Promise(resolve=>signalAnswer=resolve),applyReady=new Promise(resolve=>signalApply=resolve);
  const manager=new ProxyManager({configPath:f.file,apply:async()=>{signalApply();await applyStarted;}}),server=createConnector({port,proxyManager:manager,fetcher:async()=>{signalAnswer();await answerStarted;return Response.json({data:[]});}});server.listen(port,'127.0.0.1');await once(server,'listening');
  try{
    const settings=await(await fetch(origin+'/network/proxy',{headers:{Origin:origin}})).json();
    const post=()=>fetch(origin+'/network/proxy',{method:'POST',headers:{Origin:origin,[PROXY_TOKEN_HEADER]:settings.csrfToken,'Content-Type':'application/json'},body:JSON.stringify({enabled:false,port:7898})});
    const answer=fetch(origin+'/v1/models',{headers:{Origin:origin,Authorization:'Bearer fixture-key'}});await answerReady;assert.equal((await post()).status,409);releaseAnswer();assert.equal((await answer).status,200);
    const save=post();await applyReady;assert.equal((await post()).status,409);assert.equal((await fetch(origin+'/v1/models',{headers:{Origin:origin,Authorization:'Bearer fixture-key'}})).status,409);releaseApply();assert.equal((await save).status,200);
  }finally{releaseAnswer();releaseApply();server.closeAllConnections();await new Promise(r=>server.close(r));await f.close();}
});
test('前端代理配置独立于 GPT 凭据，并报告旧版连接层',async()=>{
  assert.equal(proxySettingsURL('chrome-extension://example/index.html'),'http://127.0.0.1:17655/network/proxy');
  assert.equal(proxySettingsURL('http://localhost:17674/'),'http://localhost:17674/network/proxy');
  const requests=[],client=new ProxySettingsClient({pageURL:'https://baiyujing.example/',fetcher:async function(url,options){assert.equal(this,undefined);requests.push(options);return Response.json(options.method==='GET'?{enabled:true,port:7897,csrfToken:'fixture-token'}:{enabled:false,port:7898});}});
  await client.save({enabled:false,port:7898});assert.equal(requests.length,2);assert.equal(requests[1].headers[PROXY_TOKEN_HEADER],'fixture-token');assert(!requests[1].headers.Authorization);assert.equal(requests[1].credentials,'omit');assert.equal(requests[1].redirect,'error');
  const old=new ProxySettingsClient({pageURL:'https://example.com',fetcher:async()=>Response.json({error:'old'},{status:426})});await assert.rejects(old.load(),/1.6.1/);
});
test('关闭代理后 fetch 实际直连，即使启动环境还指向旧代理',async()=>{
  const sockets=new Set(),proxy=http.createServer(),direct=http.createServer((req,res)=>res.end('direct'));
  proxy.on('connection',socket=>{sockets.add(socket);socket.on('close',()=>sockets.delete(socket));});
  proxy.on('connect',(req,socket)=>{socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');socket.once('data',()=>socket.end('HTTP/1.1 200 OK\r\nContent-Length: 5\r\nConnection: close\r\n\r\nproxy'));});
  await new Promise(r=>proxy.listen(0,'127.0.0.1',r));await new Promise(r=>direct.listen(0,'127.0.0.1',r));
  const settings={enabled:true,url:'http://127.0.0.1:'+proxy.address().port,noProxy:''},environment=proxyEnvironment(settings),previous=Object.fromEntries(Object.keys(environment).map(k=>[k,process.env[k]]));let network;
  try{Object.assign(process.env,environment);network=activateProxy(settings);const url='http://127.0.0.1:'+direct.address().port;assert.equal(await(await fetch(url)).text(),'proxy');network.restore();network=activateProxy({...settings,enabled:false});assert.equal(await(await fetch(url)).text(),'direct');}
  finally{network?.restore();for(const [key,value]of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}for(const socket of sockets)socket.destroy();direct.closeAllConnections();proxy.closeAllConnections();await Promise.all([new Promise(r=>direct.close(r)),new Promise(r=>proxy.close(r))]);}
});
