import {ServiceError,responseError,terminalRefreshCodes} from './service-errors.mjs';
import {SessionVault,retentionDays,DAY} from './session-vault.mjs';
import {responsesMessages} from './www/attachments.mjs';
import {normalizeModel,effortNames} from './www/model-catalog.mjs';
import {randomBytes,randomUUID,createHash,createPublicKey,verify} from 'node:crypto';
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import path from 'node:path';import os from 'node:os';
const ISSUER='https://auth.openai.com',RESOURCE='https://api.openai.com/v1';
const SCOPES='openid profile email offline_access resource.invoke chatgpt.tokens.use.direct';
const b64=()=>randomBytes(32).toString('base64url');
export function safeReturnURL(value,port=17655){
  const url=new URL(value||'http://127.0.0.1:'+port+'/');
  const origins=new Set(['https://baiyujing-start-tians.tiansamsara.chatgpt.site','https://baiyujing-start-tians.roundshrew.chatgpt.site','http://127.0.0.1:'+port,'http://localhost:'+port,'http://127.0.0.1:8766','chrome-extension://blgciodjmkfpkkmkimjbhiecnjhbakpk']);
  const origin=url.protocol==='chrome-extension:'?url.protocol+'//'+url.host:url.origin;
  if(url.username||url.password||!origins.has(origin))throw Error('登录返回地址不允许');
  return origin+(url.protocol==='chrome-extension:'?'/index.html':'/');
}
function officialURL(value){const u=new URL(value);if(u.origin!==ISSUER)throw Error('官方认证端点校验失败');return u.href;}
export function verifyIDToken(token,jwks,{clientId,nonce,subject,now=Date.now()}={}){
  const pieces=String(token).split('.');if(pieces.length!==3)throw Error('身份凭证格式错误');
  let header,claims;try{header=JSON.parse(Buffer.from(pieces[0],'base64url'));claims=JSON.parse(Buffer.from(pieces[1],'base64url'));}catch{throw Error('身份凭证格式错误');}
  if(!['RS256','ES256'].includes(header.alg)||!header.kid)throw Error('身份凭证签名类型不支持');
  const jwk=jwks.keys?.find(k=>k.kid===header.kid&&(!k.alg||k.alg===header.alg)&&(!k.use||k.use==='sig'));
  if(!jwk||jwk.kty!==(header.alg==='RS256'?'RSA':'EC'))throw Error('找不到身份凭证签名公钥');
  const key=createPublicKey({key:jwk,format:'jwk'});
  const valid=verify('sha256',Buffer.from(pieces[0]+'.'+pieces[1]),header.alg==='ES256'?{key,dsaEncoding:'ieee-p1363'}:key,Buffer.from(pieces[2],'base64url'));
  if(!valid)throw Error('身份凭证签名校验失败');
  const audience=Array.isArray(claims.aud)?claims.aud:[claims.aud];
  if(claims.iss!==ISSUER||!audience.includes(clientId)||(audience.length>1&&claims.azp!==clientId))throw Error('身份凭证签发者或接收方不匹配');
  if(typeof claims.exp!=='number'||claims.exp*1000<=now||typeof claims.sub!=='string'||!claims.sub)throw Error('身份凭证过期或缺少身份');
  if((claims.nbf&&claims.nbf*1000>now+60000)||(claims.iat&&claims.iat*1000>now+60000))throw Error('身份凭证尚未生效');
  if(nonce!==undefined&&claims.nonce!==nonce)throw Error('身份凭证随机数不匹配');
  if(subject&&claims.sub!==subject)throw Error('本次登录账号与已保存账号不一致');
  return claims;
}
export async function readResponseStream(response){
  if(!response.body)throw Error('模型没有返回响应流');
  const decoder=new TextDecoder();let buffer='',text='',completed;
  const consume=frame=>{const data=frame.split(/\r?\n/).filter(x=>x.startsWith('data:')).map(x=>x.slice(5).trimStart()).join('\n');if(!data||data==='[DONE]')return;let event;try{event=JSON.parse(data)}catch{throw Error('模型响应流格式错误');}
    if(event.type==='response.output_text.delta')text+=event.delta||'';
    if(['error','response.failed','response.incomplete'].includes(event.type)){
      const code=event.response?.error?.code||event.error?.code||event.code;
      throw responseError({error:{...event.response?.error,...event.error,code}},502);
    }
    if(event.type==='response.completed'){if(event.response?.status&&event.response.status!=='completed')throw new ServiceError('模型未完成回答，请重试。',{status:502});completed=event.response;}
  };
  for await(const chunk of response.body){buffer+=decoder.decode(chunk,{stream:true});let match;while((match=/\r?\n\r?\n/.exec(buffer))){consume(buffer.slice(0,match.index));buffer=buffer.slice(match.index+match[0].length);}}
  buffer+=decoder.decode();if(buffer.trim())consume(buffer);
  if(!completed)throw Error('ChatGPT 响应流中断，未收到完成标记');
  const answer=completed.output_text||completed.output?.flatMap(x=>x.content||[]).map(x=>x.text||x.refusal||'').join('\n')||text;
  if(!answer?.trim())throw Error('ChatGPT 没有返回文本回答');return answer.trim();
}
export class ChatGPTAuth{
  constructor({metadataPath=path.join(process.env.LOCALAPPDATA||os.tmpdir(),'BaiyujingAI','accounts.json'),fetcher=fetch,port=17655,sessionVault=process.platform==='win32'?new SessionVault(metadataPath+'.sessions.dpapi'):null,now=()=>Date.now()}={}){
    this.vault=sessionVault;this.now=now;this.metadataPath=metadataPath;this.fetcher=fetcher;this.port=port;this.sessions=new Map();this.pending=new Map();this.refreshes=new Map();this.active=null;this.error='';this.ready=this.load();
  }
  async load(){try{this.metadata=JSON.parse((await readFile(this.metadataPath,'utf8')).replace(/^\uFEFF/,''));if(!this.metadata.hostId||!Array.isArray(this.metadata.accounts))throw Error();}catch{this.metadata={hostId:'urn:uuid:'+randomUUID(),accounts:[]};}
    const saved=await this.vault?.load();for(const [state,pending] of saved?.pending||[])if(pending.expires>this.now())this.pending.set(state,pending);if(this.vault?.error)this.error=this.vault.error;
    if(saved?.sessions){for(const [id,session]of saved.sessions)if(this.metadata.accounts.some(a=>a.id===id)&&session.rememberUntil>this.now()&&typeof session.accessToken==='string')this.sessions.set(id,session);this.active=this.metadata.accounts.some(a=>a.id===saved.active)?saved.active:null;if(this.sessions.size!==saved.sessions.length)await this.persistSessions();}
  }
  async persistSessions(){if(this.vault)await this.vault.save({active:this.active,sessions:[...this.sessions],pending:[...this.pending]});}
  async retention(days){await this.ready;const session=this.sessions.get(this.active);if(!session)throw Error('请先登录 ChatGPT 账号');if(session.rememberUntil&&session.rememberUntil<=this.now()){this.sessions.delete(this.active);await this.persistSessions();throw Error('登录保持期限已到，请重新登录');}session.rememberDays=retentionDays(days);session.rememberUntil=this.now()+session.rememberDays*DAY;await this.persistSessions();return this.status();}

  async save(){await mkdir(path.dirname(this.metadataPath),{recursive:true});const tmp=this.metadataPath+'.'+randomUUID()+'.tmp';await writeFile(tmp,JSON.stringify(this.metadata),{mode:0o600});await rename(tmp,this.metadataPath);}
  async json(url,options={}){let r;try{const fetcher=this.fetcher;r=await fetcher(url,{...options,redirect:'error',signal:options.signal||AbortSignal.timeout(20000)});}catch(error){if(options.signal?.aborted)throw error;throw new ServiceError('暂时无法连接官方服务，请检查代理和网络。已保留现有登录。',{status:503,action:'retry'});}let data;try{data=await r.json()}catch{throw new ServiceError('官方服务返回内容无法解析，请稍后重试。',{status:r.ok?502:r.status,requestId:r.headers.get('x-request-id')||'',action:'retry'});}if(!r.ok)throw responseError(data,r.status,r.headers,new URLSearchParams(options.body).get('refresh_token')||'');return data;}
  async discovery(){if(this.oidc)return this.oidc;const d=await this.json(ISSUER+'/.well-known/openid-configuration');if(d.issuer!==ISSUER)throw Error('认证发现文档签发者不匹配');for(const k of ['authorization_endpoint','token_endpoint','jwks_uri','revocation_endpoint'])officialURL(d[k]);return this.oidc=d;}
  async status(){await this.ready;let changed=false;for(const [id,session]of this.sessions)if(session.rememberUntil&&session.rememberUntil<=this.now()){this.sessions.delete(id);changed=true;}if(changed)await this.persistSessions();const selected=this.metadata.accounts.find(a=>a.id===this.active);const session=this.sessions.get(this.active);return {accounts:this.metadata.accounts.map(a=>({id:a.id,label:a.label,connected:this.sessions.has(a.id),planEnabled:this.sessions.get(a.id)?.scopes.includes('chatgpt.tokens.use.direct')===true})),active:this.active,connected:!!session,planEnabled:session?.scopes.includes('chatgpt.tokens.use.direct')===true,label:selected?.label||'',rememberUntil:session?.rememberUntil||null,rememberDays:session?.rememberDays||7,persistent:!!this.vault,error:this.error};}
  async start(accountId,returnURL,days=7,reauthorize=false){await this.ready;const returnTo=safeReturnURL(returnURL,this.port);this.error='';await this.save();const d=await this.discovery();for(const [state,p] of this.pending)if(p.expires<this.now())this.pending.delete(state);if(this.pending.size>=5)throw Error('登录请求过多，请等待之前的授权完成');
    const account=accountId?this.metadata.accounts.find(a=>a.id===accountId):null;if(accountId&&!account)throw Error('所选账号不存在');const state=b64(),nonce=b64(),verifier=b64(),redirect='http://127.0.0.1:'+this.port+'/auth/callback';
    this.pending.set(state,{state,nonce,verifier,redirect,account,returnTo,rememberDays:retentionDays(days),expires:this.now()+600000});
    const url=new URL(d.authorization_endpoint);const params={client_id:account?.clientId||'dynamic_agent_client',ext_agent_host_id:this.metadata.hostId,response_type:'code',redirect_uri:redirect,scope:SCOPES,resource:RESOURCE,state,nonce,code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')};
    if(!account)params.agent_name_hint='白玉京';else if(account.email)params.login_hint=account.email;
    if(reauthorize===true)params.prompt='consent';
    for(const [k,v]of Object.entries(params))url.searchParams.set(k,v);
    await this.persistSessions();return {url:url.href};
  }
  async callback(params){await this.ready;const state=params.get('state'),pending=this.pending.get(state);if(!pending||pending.expires<this.now())throw Error('登录请求已过期或校验失败，请重新点击登录');this.pending.delete(state);await this.persistSessions();
    try{
      if(params.has('error'))throw Error(params.get('error')==='access_denied'?'你取消了本次授权，原有登录保持不变':'官方登录未完成，请重试');
      const clientId=params.get('client_id')||pending.account?.clientId;
      if(!clientId||clientId==='dynamic_agent_client'||!/^[A-Za-z0-9_.-]{1,200}$/.test(clientId))throw Error('没有收到有效的账号应用注册编号');
      if(pending.account&&clientId!==pending.account.clientId)throw Error('返回的注册编号与原账号不一致');
      const code=params.get('code');if(!code)throw Error('没有收到授权码');
      const d=await this.discovery();const tokens=await this.json(d.token_endpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:clientId,code,code_verifier:pending.verifier,redirect_uri:pending.redirect,resource:RESOURCE}).toString()});
      const jwks=await this.json(d.jwks_uri);const claims=verifyIDToken(tokens.id_token,jwks,{clientId,nonce:pending.nonce,subject:pending.account?.subject});
      if(typeof tokens.access_token!=='string'||tokens.token_type?.toLowerCase()!=='bearer'||!Number.isFinite(tokens.expires_in)||tokens.expires_in<=0)throw Error('官方返回的会话凭证不完整');
      let account=this.metadata.accounts.find(a=>a.clientId===clientId&&a.subject===claims.sub);
      if(!account){account={id:randomUUID(),clientId,subject:claims.sub,email:typeof claims.email==='string'?claims.email:'',label:(claims.email||claims.name||'ChatGPT 账号')+' · '+clientId.slice(-6)};this.metadata.accounts.push(account);}
      this.sessions.set(account.id,{accessToken:tokens.access_token,refreshToken:tokens.refresh_token,idToken:tokens.id_token,expiresAt:this.now()+tokens.expires_in*1000,rememberDays:pending.rememberDays,rememberUntil:this.now()+pending.rememberDays*DAY,scopes:String(tokens.scope||'').split(/\s+/)});
      this.active=account.id;await this.save();await this.persistSessions();this.error='';return {planEnabled:this.sessions.get(account.id).scopes.includes('chatgpt.tokens.use.direct'),returnURL:pending.returnTo};
    }catch(error){this.error=error.message;throw error;}
  }
  async select(id){await this.ready;if(!this.metadata.accounts.some(a=>a.id===id))throw Error('所选账号不存在');this.active=id;await this.persistSessions();return this.status();}
  async access(signal,accountId=this.active){await this.ready;const id=accountId,session=this.sessions.get(id),account=this.metadata.accounts.find(a=>a.id===id);if(!session||!account)throw Error('请先使用 ChatGPT 账号登录');if(session.rememberUntil&&session.rememberUntil<=this.now()){this.sessions.delete(id);await this.persistSessions();throw Error('登录保持期限已到，请重新登录');}if(!session.scopes.includes('chatgpt.tokens.use.direct'))throw Error('尚未授权使用 ChatGPT 套餐，请重新登录并允许套餐使用');if(session.expiresAt>this.now()+60000)return session.accessToken;
    if(!this.refreshes.has(id)){const promise=(async()=>{if(!session.refreshToken)throw Error('登录已过期，请重新登录');const d=await this.discovery();const t=await this.json(d.token_endpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',client_id:account.clientId,refresh_token:session.refreshToken,resource:RESOURCE}).toString(),signal});
      if(typeof t.access_token!=='string'||!Number.isFinite(t.expires_in)||t.expires_in<=0)throw Error('续期响应无效，请重新登录');
      if(t.id_token){const jwks=await this.json(d.jwks_uri);verifyIDToken(t.id_token,jwks,{clientId:account.clientId,subject:account.subject});}
      if(this.sessions.get(id)!==session)throw new ServiceError('账号连接已更改，请刷新状态。',{status:409});
      const updated={...session,accessToken:t.access_token,refreshToken:t.refresh_token||session.refreshToken,idToken:t.id_token||session.idToken,expiresAt:this.now()+t.expires_in*1000,scopes:t.scope?String(t.scope).split(/\s+/):session.scopes};this.sessions.set(id,updated);await this.persistSessions();return updated.accessToken;
    })().catch(async error=>{if(terminalRefreshCodes.has(error.code)||(!error.code&&/invalid_grant|invalid_refresh_token|refresh_token_(expired|invalidated|reused)|token_expired/.test(error.message))){this.sessions.delete(id);await this.persistSessions();}throw error;}).finally(()=>this.refreshes.delete(id));this.refreshes.set(id,promise);}return this.refreshes.get(id);
  }
  async models(signal){const token=await this.access(signal);const data=await this.json(RESOURCE+'/models',{headers:{Authorization:'Bearer '+token},signal});const models=Array.isArray(data.models)?data.models:[];return {data:models.filter(m=>m.visibility==='list'&&m.slug).map(normalizeModel).filter(Boolean)};}
  async answer(body,signal){if(typeof body.model!=='string'||body.model.length>200||!Array.isArray(body.messages)||body.messages.length>200||!body.messages.length)throw Error('对话格式错误');for(const m of body.messages){
      if(!['user','assistant'].includes(m.role))throw Error('对话角色不支持');
      if(typeof m.content==='string'){if(m.content.length>100000)throw Error('对话文字过长');continue;}
      if(!Array.isArray(m.content)||!m.content.length||m.content.length>32)throw Error('附件内容格式错误');
      for(const part of m.content){
        if(part.type==='text'&&typeof part.text==='string'&&part.text.length<=100000)continue;
        if(m.role==='user'&&part.type==='image_url'&&/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(part.image_url?.url||''))continue;
        if(m.role==='user'&&part.type==='file'&&typeof part.file?.filename==='string'&&part.file.filename.length<=200&&/^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/.test(part.file.file_data||''))continue;
        throw Error('只接受文字、内嵌图片和 PDF 附件，不接受本机路径或远程附件地址');
      }
    }
    if(body.reasoning_effort&&!(body.reasoning_effort in effortNames))throw Error('思考程度格式错误');
    if(!body.account_id||body.account_id!==this.active)throw Error('ChatGPT 账号已切换，请在连接设置中刷新账号并保存后再提问');
    const token=await this.access(signal,body.account_id);const r=await this.fetcher(RESOURCE+'/responses',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'text/event-stream'},body:JSON.stringify({model:body.model,input:responsesMessages(body.messages),store:false,stream:true,...(body.reasoning_effort?{reasoning:{effort:body.reasoning_effort}}:{})}),signal,redirect:'error'});
    if(!r.ok){let payload;try{payload=await r.json()}catch{payload={message:'ChatGPT 请求失败'};}throw responseError(payload,r.status,r.headers,token);}
    const content=await readResponseStream(r);return {choices:[{finish_reason:'stop',message:{role:'assistant',content}}]};
  }
  async logout(){await this.ready;const id=this.active,s=this.sessions.get(id),a=this.metadata.accounts.find(x=>x.id===id);let revoked=!s?.refreshToken;if(s?.refreshToken&&a){try{const d=await this.discovery();for(let i=0;i<2;i++){const r=await this.fetcher(d.revocation_endpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:s.refreshToken,token_type_hint:'refresh_token',client_id:a.clientId}).toString(),redirect:'error',signal:AbortSignal.timeout(10000)});if(r.status===200){revoked=true;break;}}}catch{}}
    this.sessions.delete(id);this.active=null;await this.persistSessions();return {revoked,message:revoked?'已退出 ChatGPT 账号':'本机已退出，但未确认远程撤销。请在 ChatGPT 设置中断开白玉京授权。'};
  }
}
