const DEFAULT_ORIGIN='http://127.0.0.1:17655';
export function proxySettingsURL(pageURL){
  const page=new URL(pageURL),local=page.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(page.hostname);
  return (local?page.origin:DEFAULT_ORIGIN)+'/network/proxy';
}
export function validateProxyForm(enabled,port){
  if(String(port).trim()===''||!Number.isInteger(Number(port))||Number(port)<1||Number(port)>65535)throw Error('代理端口请输入 1—65535 的整数');
  return {enabled:!!enabled,port:Number(port)};
}
export class ProxySettingsClient{
  constructor({pageURL,fetcher=fetch}={}){this.url=proxySettingsURL(pageURL);this.fetcher=fetcher;this.token='';}
  async request(body){
    const fetcher=this.fetcher;
    let response;try{response=await fetcher(this.url,{method:body?'POST':'GET',headers:{Accept:'application/json',...(body?{'Content-Type':'application/json','X-Baiyujing-Proxy-Token':this.token}:{})},...(body?{body:JSON.stringify(body)}:{}),credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});}catch{throw Error('无法连接本地服务，请先运行“启动AI连接.cmd”，并允许浏览器访问本机网络');}
    let value;try{value=await response.json();}catch{throw Error('本地连接层未返回代理配置，请更新至 1.6.1 并重启');}
    if(!response.ok){if([404,426].includes(response.status))throw Error('请更新本地连接包至 1.6.1 或更高版本并重新启动');throw Error(typeof value.error==='string'?value.error:value.error?.message||'代理设置请求失败');}
    return value;
  }
  async load(){const value=await this.request();this.token=value.csrfToken;return value;}
  async save(value){if(!this.token)await this.load();return this.request(validateProxyForm(value.enabled,value.port));}
}
export function initProxySettings({getNode,pageURL=location.href,permissions=globalThis.chrome?.permissions}={}){
  const section=getNode('ai-proxy-settings');if(!section)return {load:async()=>{}};
  const client=new ProxySettingsClient({pageURL}),enabled=getNode('ai-proxy-enabled'),port=getNode('ai-proxy-port'),feedback=getNode('ai-proxy-status'),save=getNode('ai-proxy-save'),refresh=getNode('ai-proxy-refresh');let busy=false;
  const controls=[enabled,port,save,refresh];
  async function permission(request){
    if(!permissions?.contains)return;
    const access={origins:[new URL(client.url).origin+'/*']};if(await permissions.contains(access))return;
    if(!request)throw Error('点击“读取设置”，允许访问本机连接层后即可配置代理');
    if(!await permissions.request(access))throw Error('未获得本机连接层的访问权限');
  }
  async function run(action){
    if(busy)return;busy=true;controls.forEach(c=>c.disabled=true);feedback.classList.remove('error');feedback.textContent='正在连接本机服务…';
    try{return await action();}catch(error){feedback.classList.add('error');feedback.textContent=error.message;}finally{busy=false;controls.forEach(c=>c.disabled=false);}
  }
  async function load({requestPermission=false}={}){return run(async()=>{await permission(requestPermission);const value=await client.load();enabled.checked=value.enabled;port.value=String(value.port);feedback.textContent=(value.enabled?'当前代理：127.0.0.1:'+value.port:'当前已关闭代理')+' · 已读取本地服务配置';});}
  refresh.onclick=()=>load({requestPermission:true});
  save.onclick=()=>{
    let value;try{value=validateProxyForm(enabled.checked,port.value);}catch(error){feedback.classList.add('error');feedback.textContent=error.message;return;}
    return run(async()=>{await permission(true);const result=await client.save(value);enabled.checked=result.enabled;port.value=String(result.port);feedback.textContent=result.enabled?'代理已保存并生效：127.0.0.1:'+result.port:'代理已关闭并保存，当前连接服务使用直连';});
  };
  return {load};
}
