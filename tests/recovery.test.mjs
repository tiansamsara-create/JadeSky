import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import path from 'node:path';
import {generateKeyPairSync,sign} from 'node:crypto';
import {indexedDB} from 'fake-indexeddb';
import {ChatGPTAuth,readResponseStream} from '../connector/chatgpt-auth.mjs';
import {ServiceError,responseError} from '../connector/service-errors.mjs';
import {createConnector} from '../connector/connector.mjs';
import {resolveCodexBinary} from '../connector/codex-runtime.mjs';
import {quotaSummary} from '../web/quota.mjs';
import {ConversationStore} from '../web/conversations.mjs';
import {prepareAttachment} from '../web/attachments.mjs';
import {requestJSON} from '../web/ai-core.mjs';
import {allowedWebURL,requestWebAnswer} from '../web/web-chat.mjs';
const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048}),jwk={...publicKey.export({format:'jwk'}),kid:'recovery',alg:'RS256'};
const jwt=nonce=>{const head=Buffer.from(JSON.stringify({alg:'RS256',kid:'recovery'})).toString('base64url'),body=Buffer.from(JSON.stringify({iss:'https://auth.openai.com',aud:'issued-client',sub:'test-subject',exp:Math.floor(Date.now()/1000)+3600,nonce})).toString('base64url');return head+'.'+body+'.'+sign('sha256',Buffer.from(head+'.'+body),privateKey).toString('base64url');};
test('关闭并重开本地服务后，未完成的授权仍可验证；已登录会话和注册编号继续保留',async()=>{
  const dir=await mkdtemp(path.resolve('work/oauth-recovery-')),metadataPath=path.join(dir,'accounts.json');let snapshot=null,nonce;
  const vault={load:async()=>structuredClone(snapshot),save:async value=>{snapshot=structuredClone(value);}};
  const fetcher=async(url,options={})=>{
    if(url.endsWith('openid-configuration'))return Response.json({issuer:'https://auth.openai.com',authorization_endpoint:'https://auth.openai.com/api/accounts/authorize',token_endpoint:'https://auth.openai.com/token',jwks_uri:'https://auth.openai.com/jwks',revocation_endpoint:'https://auth.openai.com/revoke'});
    if(url.endsWith('/jwks'))return Response.json({keys:[jwk]});
    if(url.endsWith('/token'))return Response.json({access_token:'protected-access',refresh_token:'protected-refresh',id_token:jwt(nonce),token_type:'bearer',expires_in:3600,scope:'openid chatgpt.tokens.use.direct'});
    throw Error('unexpected test endpoint');
  };
  try{
    const first=new ChatGPTAuth({metadataPath,sessionVault:vault,fetcher}),url=new URL((await first.start(undefined,'http://127.0.0.1:17655/',30)).url);nonce=url.searchParams.get('nonce');assert.equal(snapshot.pending.length,1);
    const restarted=new ChatGPTAuth({metadataPath,sessionVault:vault,fetcher});await restarted.callback(new URLSearchParams({state:url.searchParams.get('state'),client_id:'issued-client',code:'test-code'}));
    const again=new ChatGPTAuth({metadataPath,sessionVault:vault,fetcher}),status=await again.status();assert(status.connected);assert(status.planEnabled);assert.equal(status.rememberDays,30);
    const ordinary=new URL((await again.start(status.active,'http://127.0.0.1:17655/')).url),consent=new URL((await again.start(status.active,'http://127.0.0.1:17655/',7,true)).url);assert.equal(ordinary.searchParams.get('client_id'),'issued-client');assert(!ordinary.searchParams.has('prompt'));assert.equal(consent.searchParams.get('prompt'),'consent');assert(!ordinary.searchParams.has('id_token_hint'),'account credentials must not be returned to a webpage');
    assert(!JSON.stringify(status).includes('protected-'));assert(!(await readFile(metadataPath,'utf8')).includes('protected-'));
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('临时网络故障保留登录，终止性的刷新凭据错误才清除会话',async()=>{
  const dir=await mkdtemp(path.resolve('work/refresh-recovery-'));let mode='offline';
  try{const auth=new ChatGPTAuth({metadataPath:path.join(dir,'accounts.json'),sessionVault:null});await auth.ready;auth.metadata.accounts=[{id:'one',clientId:'issued-client',subject:'test-subject'}];auth.active='one';auth.sessions.set('one',{accessToken:'a',refreshToken:'r',expiresAt:0,rememberUntil:Date.now()+86400000,scopes:['chatgpt.tokens.use.direct']});auth.oidc={token_endpoint:'https://auth.openai.com/token'};
    auth.fetcher=async()=>{if(mode==='offline')throw Error('network offline');return Response.json({error:'invalid_grant'},{status:400});};
    await assert.rejects(auth.access(),error=>error.status===503);assert(auth.sessions.has('one'));
    mode='revoked';await assert.rejects(auth.access(),error=>error.code==='invalid_grant');assert(!auth.sessions.has('one'));
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('官方限额、用量服务暂不可用、拒绝授权各有独立状态；流内错误也保留代码',async()=>{
  const headers=new Headers({'x-request-id':'req-test','retry-after':'9'});
  const quota=responseError({error:{code:'subscription_sharing_usage_limit_exceeded'}},429,headers);assert.equal(quota.action,'usage');assert.equal(quota.requestId,'req-test');assert.equal(quota.retryAfter,9);
  assert.equal(responseError({error:{code:'subscription_sharing_usage_unavailable'}},503).action,'retry');assert.equal(responseError({detail:'Region unavailable'},403).status,403);
  await assert.rejects(readResponseStream(new Response('data: {"type":"response.failed","response":{"error":{"code":"subscription_sharing_usage_unavailable"}}}\n\n')),error=>error.status===503&&error.code==='subscription_sharing_usage_unavailable');
});
test('连接层和浏览器不会把真实的 429、恢复动作及请求编号丢成通用 502',async()=>{
  const port=17679,origin='http://127.0.0.1:'+port,server=createConnector({port,pairing:{ready:Promise.resolve(),verify:()=>true},chatgptAuth:{models:async()=>{throw new ServiceError('本应用额度到达上限',{status:429,code:'subscription_sharing_usage_limit_exceeded',requestId:'req-test',action:'usage'});}}});server.listen(port,'127.0.0.1');await once(server,'listening');
  try{await assert.rejects(requestJSON(origin+'/siwc/models'),error=>error.status===429&&error.action==='usage'&&error.requestId==='req-test');}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
test('零积分不等于零套餐额度；未知数据不伪装成 0% 或 100%',()=>{
  const [bucket]=quotaSummary({rateLimitsByLimitId:{codex:{limitId:'codex',primary:{usedPercent:15,windowDurationMins:10080,resetsAt:2000000000},secondary:null,credits:{balance:'0'}}}});assert.equal(bucket.windows[0].remaining,85);assert.equal(bucket.reached,false);assert.equal(bucket.credits.balance,'0');assert.deepEqual(quotaSummary({}),[]);assert.deepEqual(quotaSummary({rateLimits:{primary:{usedPercent:null}}})[0].windows,[]);
});
test('过期的桥接路径能恢复到当前安装程序，显式无效覆盖不会静默使用其他程序',async()=>{
  assert.equal(await resolveCodexBinary('C:/does-not-exist/codex.exe',{override:'',lookup:async()=>[process.execPath]}),process.execPath);
  await assert.rejects(resolveCodexBinary('C:/does-not-exist/codex.exe',{override:'C:/bad/override.exe',lookup:async()=>[process.execPath]}),/CODEX_BIN/);
});
test('消息、草稿、待发附件和当前会话一次保存，重开和导入备份后完整恢复',async()=>{
  const name='bundle-'+crypto.randomUUID(),store=new ConversationStore({name,factory:indexedDB}),attachment={id:'fixture',name:'sample.txt',kind:'document',parts:[{type:'text',text:'fixture 4387'}]};
  const saved=await store.save({id:'bundle',messages:[{role:'user',content:'测试保存'}]},{draft:'未发问题',pending:[attachment],activate:true});await store.close();
  const reopened=new ConversationStore({name,factory:indexedDB});assert.equal(await reopened.active(),saved.id);const chat=await reopened.load(saved.id);assert.equal(chat.draft,'未发问题');assert.equal(chat.pending[0].name,'sample.txt');
  const target=new ConversationStore({name:'import-'+crypto.randomUUID(),factory:indexedDB});await target.import(await reopened.export());const imported=await target.load((await target.list())[0].id);assert.equal(imported.draft,'未发问题');assert.equal(imported.pending[0].parts[0].text,'fixture 4387');
  await assert.rejects(reopened.save({id:'bad',messages:[]},{pending:[{name:'bad',parts:[{type:'image_url',image_url:{url:'https://example.com/secret'}}]}]}),/附件地址/);assert.equal(await reopened.load('bad'),null);await reopened.close();await target.close();
});
test('伪装成 PNG 的二进制不会作为图片发给模型',async()=>{await assert.rejects(prepareAttachment(new File(['not an image'],'fake.png',{type:'image/png'}),{provider:'api'}),/图片内容无法识别/);});
test('网页版接力只允许选定的官网，拒绝相似域名和非 HTTPS 地址',()=>{assert(allowedWebURL('https://chat.deepseek.com/a/chat/s/fixture','deepseek'));assert(!allowedWebURL('https://chat.deepseek.com.evil.example/','deepseek'));assert(!allowedWebURL('http://chat.deepseek.com/','deepseek'));assert(!allowedWebURL('https://accounts.google.com/','gemini'));});
test('Codex 管理接口要求正确凭据和网页来源，不能被任意网页触发登录',async()=>{
  const port=17678,origin='http://127.0.0.1:'+port;let logins=0;
  const server=createConnector({port,pairing:{ready:Promise.resolve(),verify:()=>false},localControl:{authorize:auth=>auth==='Bearer fixture',status:async()=>({connected:true,buckets:[]}),login:async()=>{logins++;return {url:'https://auth.openai.com/log-in'};}}});server.listen(port,'127.0.0.1');await once(server,'listening');
  try{assert.equal((await fetch(origin+'/local/status')).status,401);assert.equal((await fetch(origin+'/local/login/start',{method:'POST',headers:{Origin:'https://evil.example',Authorization:'Bearer fixture'},body:'{}'})).status,403);assert.equal(logins,0);assert.equal((await fetch(origin+'/local/status',{headers:{Authorization:'Bearer fixture'}})).status,200);const login=await fetch(origin+'/local/login/start',{method:'POST',headers:{Origin:origin,Authorization:'Bearer fixture','Content-Type':'application/json'},body:'{}'});assert.equal(login.status,200);assert.equal(logins,1);}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
