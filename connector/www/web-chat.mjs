import {providerById} from './provider-catalog.mjs';
export const webChatAvailable=()=>location.protocol==='chrome-extension:'&&!!globalThis.chrome?.scripting?.executeScript;
const sessionKey=(conversation,provider)=>'baiyujing.web-tab.'+conversation+'.'+provider;
export function allowedWebURL(value,provider){const selected=providerById(provider);if(!selected)return false;try{const u=new URL(value),host=new URL(selected.web).hostname;return u.protocol==='https:'&&(u.hostname===host||(provider==='kimi'&&['kimi.com','www.kimi.com'].includes(u.hostname)));}catch{return false;}}
export async function requestWebAnswer({provider,question,conversationId,signal,onStatus=()=>{},api=globalThis.chrome,storage=localStorage}={}){
  const selected=providerById(provider);if(!selected)throw Error('请选择网页版 AI');if(signal?.aborted)throw new DOMException('已停止','AbortError');if(!webChatAvailable())throw Error('网页版接力需要安装并使用白玉京新标签页扩展。普通网页可使用官方 API 或打开 AI 官网。');
  const origins=[new URL(selected.web).origin+'/*',...(provider==='kimi'?['https://kimi.com/*']:[])];
  if(!await api.permissions.contains({origins})&&!await api.permissions.request({origins}))throw Error('未获得所选 AI 官网的页面访问权限');
  let tab,record;try{record=JSON.parse(storage.getItem(sessionKey(conversationId,provider))||'null');}catch{}if(typeof record==='number')record={tabId:record};if(record?.tabId){try{const existing=await api.tabs.get(record.tabId);if(allowedWebURL(existing.url,provider)&&(!record.url||new URL(existing.url).pathname===new URL(record.url).pathname))tab=existing;}catch{}}
  if(!tab){tab=await api.tabs.create({url:allowedWebURL(record?.url,provider)?record.url:selected.web,active:true});storage.setItem(sessionKey(conversationId,provider),JSON.stringify({tabId:tab.id,url:tab.url||selected.web}));}
  onStatus('正在连接 '+selected.name+' 官网；首次使用请在官网完成登录。');
  const started=Date.now();while(tab.status!=='complete'){if(signal?.aborted)throw new DOMException('已停止','AbortError');if(Date.now()-started>25000)throw Error('AI 官网加载超时，请在官网完成登录后重试');await new Promise(r=>setTimeout(r,250));tab=await api.tabs.get(tab.id);}
  if(!allowedWebURL(tab.url,provider))throw Error('请先在 AI 官网完成账号登录，然后返回白玉京重新发送。');
  const runId=crypto.randomUUID();
  const cancel=()=>api.scripting.executeScript({target:{tabId:tab.id},func:id=>{const run=globalThis.__baiyujingWebRun;if(run?.id===id)run.cancel();},args:[runId]}).catch(()=>{});
  if(signal?.aborted)throw new DOMException('已停止','AbortError');signal?.addEventListener('abort',cancel,{once:true});
  try{const result=await api.scripting.executeScript({target:{tabId:tab.id},func:webChatInPage,args:[{provider,question,runId,timeoutMs:150000}]});if(signal?.aborted)throw new DOMException('已停止','AbortError');const current=await api.tabs.get(tab.id);if(allowedWebURL(current.url,provider))storage.setItem(sessionKey(conversationId,provider),JSON.stringify({tabId:tab.id,url:current.url}));const value=result[0]?.result;if(!value?.ok)throw Error(value?.error||'无法读取官网回答。可在官网继续，或切换 API 模式。');return {choices:[{finish_reason:'stop',message:{content:value.text}}],sourceURL:current.url};}
  finally{signal?.removeEventListener('abort',cancel);}
}
// A self-contained, isolated-world adapter. No cookies, tokens, hidden endpoints,
// security-header changes or automatic login. Runs only after the user sends.
export async function webChatInPage({provider,question,runId,timeoutMs=150000}){
  const visible=node=>!!node&&!!node.getClientRects().length&&getComputedStyle(node).visibility!=='hidden';
  const responseSelectors={chatgpt:'[data-message-author-role="assistant"]',deepseek:'.ds-markdown',qwen:'.qwen-markdown,.markdown-body,[class*="response-message"]',kimi:'.markdown-container,.markdown,[class*="segment-assistant"]',glm:'.markdown-body,[class*="markdown"]',gemini:'model-response .markdown,model-response .model-response-text,model-response'};
  const answerNodes=()=>[...document.querySelectorAll(responseSelectors[provider]||'')].filter(visible);
  const stopButton=()=>[...document.querySelectorAll('button,[role="button"]')].find(n=>visible(n)&&/^(停止|Stop)|停止生成|Stop generating|Stop response/i.test(n.getAttribute('aria-label')||n.getAttribute('title')||n.textContent.trim()));
  if(globalThis.__baiyujingWebRun)return {ok:false,error:'该官网标签页有一条白玉京请求正在进行，请先停止或等待。'};
  if(stopButton())return {ok:false,error:'官网正在回答其他内容，请等待完成后重试。'};
  if(document.querySelector('iframe[src*="challenges.cloudflare.com"],iframe[src*="recaptcha"]'))return {ok:false,error:'请在官网手动完成安全验证，然后重新发送。'};
  const editors=[...document.querySelectorAll('textarea:not([readonly]):not([disabled]),[contenteditable="true"][role="textbox"],.ProseMirror[contenteditable="true"],rich-textarea [contenteditable="true"],#prompt-textarea[contenteditable="true"]')].filter(visible);
  const editor=editors.find(n=>!/search|搜索/i.test(n.getAttribute('placeholder')||n.getAttribute('aria-label')||''));
  if(!editor)return {ok:false,error:'尚未找到官网输入框。请先登录官网；如果已登录，官网界面可能已更新，可改用 API 模式。'};
  const baseline=new Set(answerNodes()),baselineText=answerNodes().at(-1)?.innerText||'';
  let cancelled=false;const run={id:runId,cancel(){cancelled=true;const stop=stopButton();if(stop)stop.click();}};globalThis.__baiyujingWebRun=run;
  try{
    editor.focus();
    if(editor.tagName==='TEXTAREA'){Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(editor,question);editor.dispatchEvent(new Event('input',{bubbles:true}));}
    else{const selection=getSelection(),range=document.createRange();range.selectNodeContents(editor);selection.removeAllRanges();selection.addRange(range);if(!document.execCommand('insertText',false,question)){editor.textContent=question;editor.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:question}));}}
    await new Promise(r=>setTimeout(r,200));if(cancelled)return {ok:false,error:'已停止网页版请求'};
    const send=[...document.querySelectorAll('button,[role="button"]')].find(n=>visible(n)&&!n.disabled&&(n.getAttribute('data-testid')==='send-button'||/^(发送|Send|Submit)$|发送消息|Send message|Send prompt|提交/i.test(n.getAttribute('aria-label')||n.getAttribute('title')||n.textContent.trim())));
    if(!send)return {ok:false,error:'已将问题填入官网，但未识别到发送按钮。请在官网检查并手动发送；本次不会重复提交。'};
    send.click();let last='',stableSince=Date.now();const started=Date.now();
    while(Date.now()-started<timeoutMs){
      if(cancelled)return {ok:false,error:'已停止网页版请求'};
      const nodes=answerNodes(),latest=nodes.at(-1),text=latest?.innerText?.trim()||'',fresh=latest&&(!baseline.has(latest)||text!==baselineText);
      if(fresh&&text&&text!==last){last=text;stableSince=Date.now();}
      if(fresh&&last&&!stopButton()&&Date.now()-stableSince>2600&&Date.now()-started>3500)return {ok:true,text:last.slice(0,150000)};
      await new Promise(r=>setTimeout(r,300));
    }
    return {ok:false,error:'官网回答尚未确认完成，请在官网继续查看。白玉京不会把未完成内容当成完整答案。'};
  }catch(error){return {ok:false,error:'官网连接未完成：'+String(error.message).slice(0,180)};}
  finally{if(globalThis.__baiyujingWebRun===run)delete globalThis.__baiyujingWebRun;}
}
