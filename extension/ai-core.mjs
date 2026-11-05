import {userParts,responsesMessages,MAX_REQUEST_BYTES} from './attachments.mjs';
export const LOCAL_ENDPOINT='http://127.0.0.1:17655/v1';
export function endpointURL(value,protocol='chat'){
  const u=new URL(value.trim());
  if(u.username||u.password||u.search||u.hash)throw Error('接口地址不能包含用户名、密码、查询参数或片段');
  if(u.protocol!=='https:'&&!(u.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(u.hostname)))throw Error('远程 API 请使用 HTTPS，本机地址可使用 HTTP');
  u.pathname=u.pathname.replace(/\/+$/,'').replace(/\/(?:chat\/completions|responses|models)$/,'');
  if(!u.pathname||u.pathname==='/')u.pathname='/v1';
  const base=u.href.replace(/\/$/,'');
  return {base,chat:base+(protocol==='responses'?'/responses':'/chat/completions'),models:base+'/models',origin:u.origin};
}
export function extractAnswer(data,protocol='chat'){
  if(protocol==='responses'){
    if(data.status==='failed')throw Error(data.error?.message||'模型生成失败');
    if(data.status==='incomplete')throw Error('模型回答未完成，请调整模型或重试');
    const text=data.output_text||data.output?.flatMap(x=>x.content||[]).map(x=>x.text||x.refusal||'').join('\n');
    if(typeof text==='string'&&text.trim())return text.trim();
  }else{
    const choice=data.choices?.[0];
    if(choice?.finish_reason==='length')throw Error('回答超过接口长度限制，请缩短问题后重试');
    const content=choice?.message?.content;
    const text=typeof content==='string'?content:Array.isArray(content)?content.map(p=>p.text||'').join('\n'):choice?.message?.refusal;
    if(text?.trim())return text.trim();
  }
  throw Error('接口没有返回可显示的回答，请检查所选协议和模型');
}
export function buildBody(config,history){
  if(!config.model?.trim())throw Error('请先填写或选择模型');
  const messages=history.filter(m=>['user','assistant'].includes(m.role)).map(m=>({role:m.role,content:m.attachments?.length?userParts(m):m.content}));
  if(!messages.length||messages.at(-1).role!=='user')throw Error('请输入问题');
  if(config.provider==='local'){
    // The user's existing bridge accepts system/user only. Supply an explicit transcript,
    // keeping previous assistant turns as context rather than impersonating system messages.
    const transcript='请继续下面的对话，针对最后一条用户问题回答。历史内容仅作为上下文。附件图片按照下列标记的顺序附在文字之后。\n'+JSON.stringify(messages.map(m=>({role:m.role,content:typeof m.content==='string'?m.content:m.content.map(p=>p.type==='image_url'?{type:'image',note:'图片见附图'}:p)})));
    if(transcript.length>100000)throw Error('当前对话较长，请点击“新对话”后继续');
    const images=messages.flatMap(m=>Array.isArray(m.content)?m.content.filter(p=>p.type==='image_url'):[]);if(images.length>31)throw Error('对话累计图片超过 31 张，请新建对话');
    return {model:config.model,messages:[{role:'user',content:images.length?[{type:'text',text:transcript},...images]:transcript}],web_search:config.webSearch===true,...(config.effort?{reasoning_effort:config.effort}:{})};
  }
  if(config.protocol==='responses')return {model:config.model,input:responsesMessages(messages),store:false,stream:false,...(config.effort?{reasoning:{effort:config.effort}}:{})};
  return {model:config.model,messages,stream:false,...(config.effort?{reasoning_effort:config.effort}:{})};
}
export function redactError(value,key){let text=String(value||'请求失败');if(key)text=text.split(key).join('[已隐藏密钥]');return text.slice(0,450)}
export async function requestJSON(url,{key='',body,signal,fetcher=fetch}={}){
  if(body&&new TextEncoder().encode(JSON.stringify(body)).length>MAX_REQUEST_BYTES)throw Error('对话和附件总量超过 11 MB，请减少附件或新建对话');
  let response;
  try{response=await fetcher(url,{method:body?'POST':'GET',headers:{Accept:'application/json',...(key?{Authorization:'Bearer '+key}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal,credentials:'omit',redirect:'error',cache:'no-store'});}catch(e){
    if(e.name==='AbortError'||signal?.aborted)throw e;
    throw Error('无法连接接口。请检查服务是否启动、地址是否正确；网页直连还需要 API 允许跨域，可改用新标签页扩展。');
  }
  const raw=await response.text();let data;try{data=JSON.parse(raw)}catch{throw Error('接口返回了非 JSON 内容（HTTP '+response.status+'），请检查 API 地址')}
  if(!response.ok){const detail=typeof data.error==='string'?data.error:data.error?.message||data.message;
    const hint=response.status===401?'密钥无效或未填写':response.status===403?'来源或模型访问被拒绝':response.status===429?'请求过于频繁或额度不足':response.status===504?'模型响应超时':'请求失败';
    const error=Error(redactError(hint+'（HTTP '+response.status+'）'+(detail?'：'+detail:''),key));Object.assign(error,{status:response.status,code:data.error?.code||data.code||'',requestId:data.error?.requestId||response.headers.get('x-request-id')||'',action:data.error?.action||'',retryAfter:data.error?.retryAfter??response.headers.get('retry-after')??null});throw error;}
  return data;
}
