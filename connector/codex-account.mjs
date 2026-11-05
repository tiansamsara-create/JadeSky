import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {ServiceError} from './service-errors.mjs';
import {quotaSummary} from './www/quota.mjs';
// This process only exposes account status, official login and quota reads. It
// never forwards auth files/tokens or accepts arbitrary RPC names from webpages.
export class CodexAccount{
  constructor({binary,cwd,spawnProcess=spawn}={}){Object.assign(this,{binary,cwd,spawnProcess});this.pending=new Map();this.seq=0;this.starting=null;this.child=null;}
  async ready(){
    if(this.starting)return this.starting;
    this.starting=(async()=>{
      const child=this.child=this.spawnProcess(this.binary,['app-server','--listen','stdio://','-c','features.shell_tool=false','-c','features.apps=false','-c','features.multi_agent=false','-c','mcp_servers={}'],{cwd:this.cwd,windowsHide:true,stdio:['pipe','pipe','pipe']});
      child.stderr.on('data',()=>{});child.stdin.on('error',()=>{});
      createInterface({input:child.stdout}).on('line',line=>{if(line.length>1024*1024)return;let message;try{message=JSON.parse(line)}catch{return;}
        if(message.id!==undefined&&message.method){child.stdin.write(JSON.stringify({id:message.id,error:{code:-32601,message:'Account controls only'}})+'\n');return;}
        const call=this.pending.get(message.id);if(!call)return;this.pending.delete(message.id);clearTimeout(call.timer);message.error?call.reject(new ServiceError(String(message.error.message||'Codex 请求失败').slice(0,300),{status:502,code:String(message.error.code)})):call.resolve(message.result);
      });
      const fail=()=>{for(const call of this.pending.values()){clearTimeout(call.timer);call.reject(new ServiceError('Codex 账号服务已停止，请重新读取状态。',{status:503,action:'retry'}));}this.pending.clear();if(this.child===child){this.child=null;this.starting=null;}};
      child.on('error',fail);child.on('exit',fail);
      await this.raw('initialize',{clientInfo:{name:'baiyujing_account',title:'白玉京',version:'2.0.0'}});child.stdin.write('{"method":"initialized"}\n');
    })().catch(error=>{this.starting=null;throw error;});return this.starting;
  }
  raw(method,params){return new Promise((resolve,reject)=>{if(!this.child)return reject(new ServiceError('无法启动 Codex，请检查已安装桥接。',{status:503}));const id=++this.seq,timer=setTimeout(()=>{this.pending.delete(id);reject(new ServiceError('读取 Codex 账号超时，请检查网络或代理。',{status:504,action:'retry'}));},25000);this.pending.set(id,{resolve,reject,timer});this.child.stdin.write(JSON.stringify({id,method,...(params?{params}:{})})+'\n');});}
  async rpc(method,params){await this.ready();return this.raw(method,params);}
  async status(){const data=await this.rpc('account/read',{refreshToken:true}),account=data.account;let limits=null,quotaError='';if(account?.type==='chatgpt'){try{limits=await this.rpc('account/rateLimits/read');}catch(error){quotaError=error.message;}}
    return {connected:!!account,type:account?.type||null,email:account?.email||'',plan:account?.planType||'',requiresOpenaiAuth:data.requiresOpenaiAuth===true,buckets:quotaSummary(limits||{}),quotaError,quotaAvailable:!!limits,checkedAt:Date.now()};
  }
  async login(device=false){const data=await this.rpc('account/login/start',{type:device?'chatgptDeviceCode':'chatgpt'});const raw=data.authUrl||data.verificationUrl||data.verificationUri;
    const url=new URL(raw);if(!['https://auth.openai.com','https://chatgpt.com'].includes(url.origin))throw new ServiceError('Codex 返回的官方登录地址无效。',{status:502});
    return {url:url.href,loginId:data.loginId||'',userCode:data.userCode||'',device};
  }
  close(){this.child?.kill();}
}
