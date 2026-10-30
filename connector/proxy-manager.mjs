import {readFile,writeFile,rename,unlink} from 'node:fs/promises';
import {randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import {proxySettings} from './proxy-network.mjs';

export const PROXY_TOKEN_HEADER='X-Baiyujing-Proxy-Token';
export function validateProxyInput(value){
  if(typeof value?.enabled!=='boolean'||!Number.isInteger(value?.port)||value.port<1||value.port>65535)throw Error('请输入 1—65535 的整数端口，并选择代理开关');
  return proxySettings({enabled:value.enabled,url:'http://127.0.0.1:'+value.port});
}
export class ProxyManager{
  constructor({configPath=new URL('./proxy.config.json',import.meta.url),apply=async()=>{},now=()=>Date.now()}={}){
    this.configPath=configPath;this.apply=apply;this.now=now;this.tokens=new Map();this.saving=false;
    this.ready=readFile(configPath,'utf8').then(raw=>{this.settings=proxySettings(JSON.parse(raw.replace(/^\uFEFF/,'')));});
  }
  async read(origin){
    await this.ready;
    let grant=this.tokens.get(origin);if(!grant||grant.expires<=this.now()){grant={token:randomBytes(32).toString('base64url'),expires:this.now()+900000};this.tokens.set(origin,grant);}
    return {enabled:this.settings.enabled,port:this.settings.port,host:'127.0.0.1',csrfToken:grant.token};
  }
  verify(origin,token){
    const grant=this.tokens.get(origin),candidate=Buffer.from(String(token||'')),expected=Buffer.from(grant?.token||'');
    return !!grant&&grant.expires>this.now()&&candidate.length===expected.length&&timingSafeEqual(candidate,expected);
  }
  async persist(settings){
    const target=this.configPath instanceof URL?new URL(this.configPath):this.configPath;
    const temp=target instanceof URL?new URL(target.href+'.'+randomUUID()+'.tmp'):target+'.'+randomUUID()+'.tmp';
    try{await writeFile(temp,JSON.stringify({enabled:settings.enabled,url:settings.url},null,2)+'\n',{flag:'wx',mode:0o600});await rename(temp,target);}finally{await unlink(temp).catch(()=>{});}
  }
  async update(value){
    await this.ready;if(this.saving)throw Error('正在保存代理，请稍后重试');
    const next=validateProxyInput(value),previous=this.settings;this.saving=true;
    try{
      await this.persist(next);
      try{await this.apply(next);}catch(error){await this.persist(previous);await this.apply(previous);throw error;}
      this.settings=next;return {enabled:next.enabled,port:next.port,host:'127.0.0.1',message:'代理设置已保存并生效'};
    }finally{this.saving=false;}
  }
}
