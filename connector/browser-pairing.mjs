import {retentionDays,DAY} from './session-vault.mjs';
import {randomBytes,createHash} from 'node:crypto';
import {safeReturnURL} from './chatgpt-auth.mjs';
const random=()=>randomBytes(32).toString('base64url');
const hash=value=>createHash('sha256').update(value).digest('base64url');
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const getOrigin=value=>{const u=new URL(value);return u.protocol==='chrome-extension:'?u.protocol+'//'+u.host:u.origin;};
export class BrowserPairing{
  constructor({port=17655,now=()=>Date.now(),vault=null}={}){this.port=port;this.now=now;this.vault=vault;this.pending=new Map();this.tokens=new Map();this.flush=Promise.resolve();this.ready=this.load();}
  async load(){const saved=await this.vault?.load();for(const [key,value]of saved?.tokens||[])if(value.expires>this.now())this.tokens.set(key,value);}
  persist(){this.flush=this.vault?this.vault.save({tokens:[...this.tokens]}):Promise.resolve();return this.flush;}
  extend(authorization,days){const token=String(authorization||'').replace(/^Bearer /,'');const record=this.tokens.get(hash(token));if(!record)throw Error('本机连接已过期');record.expires=this.now()+retentionDays(days)*DAY;this.persist();return record.expires;}
  revoke(authorization){this.tokens.delete(hash(String(authorization||'').replace(/^Bearer /,'')));return this.persist();}
  prune(){for(const [key,p]of this.pending)if(p.expires<this.now())this.pending.delete(key);for(const [key,t]of this.tokens)if(t.expires<this.now())this.tokens.delete(key);}
  begin(params){this.prune();const state=params.get('state'),challenge=params.get('challenge'),returnURL=safeReturnURL(params.get('return_to'),this.port);
    if(!/^[A-Za-z0-9_-]{43,86}$/.test(state||'')||!/^[A-Za-z0-9_-]{43}$/.test(challenge||''))throw Error('本机连接请求格式无效');
    if(this.pending.size>=20)throw Error('待确认的连接过多，请稍后重试');
    const previous=this.pending.get(state);if(previous){if(previous.challenge!==challenge||previous.returnURL!==returnURL)throw Error('本机连接请求不匹配');return this.page(previous);}
    const request={state,challenge,returnURL,origin:getOrigin(returnURL),rememberDays:retentionDays(params.get('remember_days')),csrf:random(),approved:false,expires:this.now()+600000};this.pending.set(state,request);return this.page(request);
  }
  page(p){return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>白玉京 · 确认本机连接</title><style>body{margin:0;background:#f1f4ec;color:#304333;font:17px/1.8 system-ui,sans-serif}main{max-width:560px;margin:8vh auto;padding:30px;background:#fffef8;border:1px solid #d3dec9;border-radius:20px}h1{font-size:26px}button{width:100%;padding:14px;border:0;border-radius:10px;background:#50785b;color:white;font-size:18px;cursor:pointer}code{overflow-wrap:anywhere}@media(max-width:620px){main{margin:25px 15px;padding:24px}}</style><main><h1>允许白玉京连接本机服务？</h1><p>请求页面：<code>'+escape(p.origin)+'</code></p><p>允许后，此页面可发起 ChatGPT 官方登录并发送你在白玉京中输入的问答。无需填写任何连接密钥。</p><p>账号登录和套餐授权仍在 OpenAI 官方页面完成。本机连接按选择的期限保持，使用 Windows 当前用户加密保存。</p><form action="/connect/approve" method="post"><input type="hidden" name="state" value="'+escape(p.state)+'"><input type="hidden" name="csrf" value="'+escape(p.csrf)+'"><button>允许本机连接并继续</button></form><p>不希望连接时，直接关闭此页面即可。</p></main></html>';}
  approve(params,origin){this.prune();const p=this.pending.get(params.get('state'));if(!p)throw Error('连接确认已过期，或本机服务已重新启动。请返回白玉京重新点击 Continue with ChatGPT。');if(!['http://127.0.0.1:'+this.port,'http://localhost:'+this.port].includes(origin))throw Error('浏览器未提供有效的本机来源，请返回白玉京重新发起连接。');if(p.csrf!==params.get('csrf'))throw Error('本机确认信息不匹配，请返回白玉京重新发起连接。');p.approved=true;return p.returnURL+'#byj-connect='+encodeURIComponent(p.state);}
  redeem({state,verifier},origin){this.prune();const p=this.pending.get(state);if(!p||!p.approved)throw Error('请先在本机确认页面允许连接');if(typeof verifier!=='string'||hash(verifier)!==p.challenge||(origin&&origin!==p.origin))throw Error('本机连接校验失败');
    const token=random();this.tokens.set(hash(token),{origin:p.origin,expires:this.now()+p.rememberDays*DAY});this.pending.delete(state);this.persist();return {token,expiresIn:p.rememberDays*DAY/1000,expiresAt:this.now()+p.rememberDays*DAY};}
  verify(authorization,origin){this.prune();const token=String(authorization||'').replace(/^Bearer /,'');const record=this.tokens.get(hash(token));return !!record&&(!origin||origin===record.origin);}
}
