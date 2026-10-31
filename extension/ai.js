import {connectorOrigin,migrateChatGPTEndpoint,checkLoginService} from './local-service.mjs';
import {initProxySettings} from './proxy-settings.mjs';
import {ConversationStore,safeConnection,conversationTitle,connectionLabel} from './conversations.mjs';
import {LOCAL_ENDPOINT,endpointURL,extractAnswer,buildBody,requestJSON,redactError} from './ai-core.mjs';
import {beginChatGPTLogin} from './login-flow.mjs';
import {prepareAttachment,adaptConversationAttachments,MAX_FILES,MAX_REQUEST_BYTES} from './attachments.mjs';
import {normalizeModel,effortNames} from './model-catalog.mjs';
import {createConnectionAttempt} from './browser-connection.mjs';
const el=id=>document.getElementById(id), SETTINGS='baiyujing.ai.config.v1', SECRETS='baiyujing.ai.keys.v1';
const proxyControls=initProxySettings({getNode:el});
const seed={provider:'local',profiles:{local:{endpoint:LOCAL_ENDPOINT,model:'',effort:'',webSearch:false,protocol:'chat'},api:{endpoint:'',model:'',protocol:'chat'},chatgpt:{endpoint:connectorOrigin(location.href)+'/siwc',model:'',protocol:'chat',accountId:'',accountLabel:'',rememberDays:7}}};
let settings=structuredClone(seed),keys={},catalog=[],history=[],searchMode='search',controller=null,requestGeneration=0,lastFailure=false;
try{const s=JSON.parse(localStorage.getItem(SETTINGS));if(s?.profiles&&['local','api','chatgpt'].includes(s.provider)){settings.provider=s.provider;for(const p of ['local','api','chatgpt'])settings.profiles[p]={...seed.profiles[p],...s.profiles[p]};}}catch{}
try{keys={...JSON.parse(localStorage.getItem(SECRETS)||'{}'),...JSON.parse(sessionStorage.getItem(SECRETS)||'{}')};}catch{}
settings.profiles.chatgpt.endpoint=migrateChatGPTEndpoint(settings.profiles.chatgpt.endpoint,location.href);
const secretID=c=>c.provider+'|'+endpointURL(c.endpoint,c.protocol).base;
const active=()=>({...settings.profiles[settings.provider],provider:settings.provider});
const keyFor=c=>{try{const item=keys[secretID(c)];return item?.expiresAt&&item.expiresAt<=Date.now()?'':item?.key||'';}catch{return '';}};
function readConfig(){const provider=el('ai-provider').value;return {provider,endpoint:el('ai-endpoint').value.trim(),model:el('ai-model').value.trim(),protocol:provider==='api'?el('ai-protocol').value:'chat',...(provider==='chatgpt'?{accountId:el('ai-account').value,accountLabel:el('ai-account').selectedOptions[0]?.textContent||'',rememberDays:Number(el('ai-remember-days').value)||7}:{}),effort:el('ai-effort').value,webSearch:el('ai-web-search').checked};}
function status(text){el('ai-config-status').textContent=text;}
function fillModelOptions(){
  el('ai-model-options').replaceChildren(new Option(catalog.length?'请选择模型':'请先获取模型',''),...catalog.map(m=>new Option(m.displayName===m.id?m.id:m.displayName+' · '+m.id,m.id)));
  if(!catalog.some(m=>m.id===el('ai-model').value)&&el('ai-model').value)el('ai-model-options').append(new Option('手动模型 · '+el('ai-model').value,el('ai-model').value));
  el('ai-model-options').value=el('ai-model').value;
}
function modelMeta(wanted=el('ai-effort').value){
  const selected=catalog.find(x=>x.id===el('ai-model').value),declared=selected?.supportedReasoningEfforts||[],fallback=el('ai-provider').value==='local'?[]:['low','medium','high','xhigh','max','ultra'].map(reasoningEffort=>({reasoningEffort})),choices=declared.length?declared:fallback;
  el('ai-effort').replaceChildren(new Option('模型默认'+(selected?.defaultReasoningEffort?'（'+(effortNames[selected.defaultReasoningEffort]||selected.defaultReasoningEffort)+'）':''),''),...choices.map(e=>new Option((effortNames[e.reasoningEffort]||e.reasoningEffort)+' · '+e.reasoningEffort,e.reasoningEffort)));
  if([...el('ai-effort').options].some(o=>o.value===wanted))el('ai-effort').value=wanted;
  el('ai-effort-help').textContent=declared.length?'显示所选模型提供的 '+declared.length+' 个档位，选择后会随提问发送。':choices.length?'接口未声明支持的档位。默认不发送思考参数；手动选择需所用服务支持。':'获取模型后显示各模型支持的思考档位。';
}
function fillConfig(){
  const p=el('ai-provider').value,c={provider:p,...settings.profiles[p]};
  el('ai-endpoint').value=c.endpoint;el('ai-endpoint').readOnly=p==='chatgpt';el('ai-model').value=c.model;el('ai-protocol').value=c.protocol||'chat';el('ai-web-search').checked=c.webSearch===true;el('ai-remember-days').value=String(c.rememberDays||7);
  el('ai-local-help').hidden=p!=='local';el('ai-credentials').hidden=p==='chatgpt';el('ai-local-options').hidden=p!=='local';el('ai-protocol-label').hidden=p!=='api';el('ai-chatgpt-options').hidden=p!=='chatgpt';
  el('ai-forget-key').textContent=p==='chatgpt'?'断开本机连接':'清除已存密钥';
  el('ai-key-label').textContent=p==='local'?'本地连接密钥':p==='chatgpt'?'本机连接密钥（不是 API Key）':'API Key';
  el('ai-endpoint-help').textContent=p==='local'?'网页连接层默认 http://127.0.0.1:17655/v1，复用已有 17653 Codex 桥接。':p==='chatgpt'?'账号登录通过本机连接层处理，账号凭证不会返回网页。':'填写服务商给你的 API 基础地址或完整请求地址。';
  let secret;try{secret=keys[secretID(c)]}catch{}
  el('ai-key').value=keyFor(c);el('ai-remember-key').checked=secret?.remember===true;el('ai-key').type='password';el('ai-key-show').textContent='显示密钥';
  catalog=(c.models||[]).map(normalizeModel).filter(Boolean);fillModelOptions();modelMeta(c.effort||'');status('');
  stopLoginPolling();el('ai-continue-login').hidden=true;
  if(p==='chatgpt'){el('ai-account').replaceChildren(new Option('添加新账号',''));el('ai-account-status').textContent='无需填写密钥。点击 Continue with ChatGPT，首次使用时确认本机连接即可。';if(el('ai-key').value)refreshChatGPTStatus().catch(e=>{el('ai-account-status').textContent=e.message;});}
}
function openConfig(){if(controller){status('请先停止当前回答再修改连接');return;}el('ai-provider').value=settings.provider;fillConfig();el('ai-config').showModal();proxyControls.load();}
async function allowEndpoint(c){const origin=endpointURL(c.endpoint,c.protocol).origin;if(globalThis.chrome?.permissions?.request){const access={origins:[origin+'/*']};if(await chrome.permissions.contains(access))return;const allowed=await chrome.permissions.request(access);if(!allowed)throw Error('未获得该接口地址的访问权限');}}
function updateHeader(){let c=active();el('ai-current-model').textContent=(c.provider==='local'?'本地 Codex':c.provider==='chatgpt'?'ChatGPT 账号':'自定义 API')+' · '+(c.model||'尚未配置')+(c.provider==='chatgpt'&&c.accountLabel?' · '+c.accountLabel:'')+(c.effort?' · 思考：'+(effortNames[c.effort]||c.effort):'')+(c.provider==='local'&&c.webSearch?' · 可联网':'');el('ai-plan-usage').hidden=c.provider!=='chatgpt';}
function resetConversationMemory(){history=[];pendingAttachments=[];attachmentRevision++;renderAttachments();lastFailure=false;el('ai-question').value='';renderHistory();setBusy(false);}
async function clearHistory(){await conversationReady;if(conversationSwitching)return;conversationSwitching=true;requestGeneration++;controller?.abort();controller=null;try{await persistConversation();currentChatId=crypto.randomUUID();chatCreatedAt=Date.now();chatConnection=null;chatStored=false;versions.set(currentChatId,0);resetConversationMemory();await conversationStore.activate(currentChatId);sessionStorage.setItem('baiyujing.ai.active-chat',currentChatId);el('ai-chat-title').textContent='新对话';el('ai-history-status').textContent='提问后自动保存';}catch(error){historyStorageError(error);}finally{conversationSwitching=false;}}

function textWithLinks(node,text){const pattern=/https?:\/\/[^\s<>"'）\]】]+/g;let last=0;for(const match of text.matchAll(pattern)){node.append(document.createTextNode(text.slice(last,match.index)));const a=document.createElement('a');a.textContent=match[0];a.href=match[0];a.target='_blank';a.rel='noopener noreferrer';node.append(a);last=match.index+match[0].length;}node.append(document.createTextNode(text.slice(last)));}
function addMessage(role,content,attachments=[]){const block=document.createElement('article');block.className='ai-message '+role;const label=document.createElement('span');label.className='ai-message-label';label.textContent=role==='user'?'你':role==='error'?'连接提示':'白玉京 AI';const body=document.createElement('div');body.className='ai-message-content';textWithLinks(body,content);for(const item of attachments){const card=document.createElement('div');card.className='ai-sent-file';if(item.preview){const img=document.createElement('img');img.src=item.preview;img.alt=item.name;card.append(img);}const title=document.createElement('span');title.textContent='📎 '+item.name;card.append(title);body.append(card);}block.append(label,body);el('ai-transcript').append(block);el('ai-transcript').scrollTop=el('ai-transcript').scrollHeight;}
function renderHistory(){el('ai-transcript').replaceChildren();if(!history.length){const welcome=document.createElement('div');welcome.className='ai-welcome';const title=document.createElement('strong');title.textContent='云上问答';const hint=document.createElement('p');hint.textContent='在这里提问、追问，答案直接呈现在页面中。';welcome.append(title,hint);el('ai-transcript').append(welcome);}else history.forEach(m=>addMessage(m.role,m.content,m.attachments));}
function setBusy(busy){el('ai-history-open').disabled=busy;el('ai-add-files').disabled=busy||attachmentBusy;el('ai-send').disabled=busy||attachmentBusy;el('ai-question').disabled=busy;el('ai-stop').hidden=!busy;el('ai-retry').hidden=busy||!lastFailure;el('ai-open-config').disabled=busy;el('ai-current-model').classList.toggle('busy',busy);if(busy)el('ai-current-model').textContent+=' · 正在思考…';else updateHeader();}
async function ask(question,retry=false){await conversationReady;if(controller||attachmentBusy||conversationSwitching)return;const c=active();try{endpointURL(c.endpoint,c.protocol);if(!c.model)throw Error('请先选择模型');if(c.provider!=='api'&&!keyFor(c))throw Error('请先填写本地连接密钥');}catch{openConfig();return;}
  if(!retry){if(!question.trim()&&!pendingAttachments.length)return;history.push({role:'user',content:question.trim(),...(pendingAttachments.length?{attachments:pendingAttachments}:{})});pendingAttachments=[];renderAttachments();}
  if(!history.length)return;el('ai-question').value='';if(!el('ai-dialog').open)el('ai-dialog').showModal();renderHistory();lastFailure=false;controller=new AbortController();const current=++requestGeneration,signal=controller.signal;let timeout=false;const timer=setTimeout(()=>{timeout=true;controller?.abort();},210000);setBusy(true);
  try{chatConnection=safeConnection(c);await persistConversation();const urls=endpointURL(c.endpoint,c.protocol),body={...buildBody(c,await adaptConversationAttachments(history,c)),...(c.provider==='chatgpt'?{account_id:c.accountId}:{})};const data=await requestJSON(urls.chat,{key:keyFor(c),body,signal});if(current!==requestGeneration)return;const answer=extractAnswer(data,c.protocol);history.push({role:'assistant',content:answer});addMessage('assistant',answer);await persistConversation();}
  catch(error){if(current!==requestGeneration)return;lastFailure=true;const message=signal.aborted?(timeout?'等待回答超时，请稍后重试。':'已停止本次回答，可以重试或继续提问。'):redactError(error.message,keyFor(c));history.push({role:'error',content:message});addMessage('error',message);await persistConversation();}
  finally{clearTimeout(timer);if(current===requestGeneration){controller=null;setBusy(false);el('ai-question').focus();}}
}

const conversationStore=new ConversationStore(),versions=new Map(),chatAliases=new Map();
let currentChatId=crypto.randomUUID(),chatCreatedAt=Date.now(),chatConnection=null,chatStored=false,conversationSwitching=false,conversationReady,saveQueue=Promise.resolve(),draftTimer=null;
function historyStorageError(error){el('ai-history-status').textContent='聊天未保存：'+(error?.message||'请检查浏览器存储空间');el('ai-history-status').classList.add('error');}
function persistConversation({force=false}={}){
  if(!force&&!history.length&&!el('ai-question').value.trim()&&!pendingAttachments.length)return Promise.resolve();
  const originalId=currentChatId,snapshot={id:originalId,createdAt:chatCreatedAt,connection:chatConnection||safeConnection(active()),messages:structuredClone(history),title:conversationTitle(history,el('ai-question').value)},draft=el('ai-question').value,pending=structuredClone(pendingAttachments);
  el('ai-history-status').textContent='正在保存…';
  const task=saveQueue.catch(()=>{}).then(async()=>{const id=chatAliases.get(originalId)||originalId;const saved=await conversationStore.save({...snapshot,id,version:versions.get(id)||0});versions.set(saved.id,saved.version);if(saved.forked)chatAliases.set(originalId,saved.id);await conversationStore.draft(saved.id,draft);await conversationStore.pending(saved.id,pending);
    if(currentChatId===originalId||currentChatId===id){currentChatId=saved.id;chatStored=true;await conversationStore.activate(saved.id);sessionStorage.setItem('baiyujing.ai.active-chat',saved.id);el('ai-chat-title').textContent=saved.title;el('ai-history-status').classList.remove('error');el('ai-history-status').textContent=saved.forked?'已另存当前标签页的对话':'已保存在此浏览器';}return saved;});
  saveQueue=task;return task.catch(error=>{historyStorageError(error);return null;});
}
async function persistDraft(){try{await conversationReady;if(!chatStored){await persistConversation();return;}await conversationStore.draft(currentChatId,el('ai-question').value);}catch(error){historyStorageError(error);}}
async function persistPending(){await persistConversation({force:true});}
async function openConversation(id){await conversationReady;await persistConversation();requestGeneration++;controller?.abort();controller=null;const chat=await conversationStore.load(id);if(!chat)throw Error('该对话已被删除');currentChatId=chat.id;chatCreatedAt=chat.createdAt;chatConnection=chat.connection;chatStored=true;versions.set(chat.id,chat.version);history=chat.messages;pendingAttachments=chat.pending||[];attachmentRevision++;el('ai-question').value=chat.draft||'';lastFailure=history.filter(m=>m.role!=='error').at(-1)?.role==='user';renderHistory();renderAttachments();setBusy(false);el('ai-chat-title').textContent=chat.title;el('ai-history-status').textContent=lastFailure?'上次提问未完成，可点击重试':'已从此浏览器恢复';await conversationStore.activate(id);sessionStorage.setItem('baiyujing.ai.active-chat',id);}
async function showConversationList(){await conversationReady;await persistConversation();const list=el('ai-history-list');list.replaceChildren();const chats=await conversationStore.list();if(!chats.length){list.textContent='还没有聊天记录。发起对话后会自动保存在这里。';return;}
  for(const chat of chats){const row=document.createElement('div');row.className='ai-history-row'+(chat.id===currentChatId?' active':'');const open=document.createElement('button');open.type='button';open.className='ai-history-select';const title=document.createElement('strong');title.textContent=chat.title;const detail=document.createElement('small');detail.textContent=connectionLabel(chat.connection)+' · '+new Date(chat.updatedAt).toLocaleString('zh-CN');open.append(title,detail);open.onclick=async()=>{try{await openConversation(chat.id);el('ai-history-dialog').close();if(!el('ai-dialog').open)el('ai-dialog').showModal();}catch(e){el('ai-history-feedback').textContent=e.message;}};
    const remove=document.createElement('button');remove.type='button';remove.className='ai-history-delete';remove.textContent='删除';remove.setAttribute('aria-label','删除对话 '+chat.title);remove.onclick=async()=>{try{await conversationStore.delete(chat.id);if(chat.id===currentChatId){requestGeneration++;controller?.abort();controller=null;currentChatId=crypto.randomUUID();chatCreatedAt=Date.now();chatConnection=null;chatStored=false;resetConversationMemory();await conversationStore.activate(currentChatId);el('ai-chat-title').textContent='新对话';}await showConversationList();el('ai-history-feedback').textContent='对话已删除';}catch(e){el('ai-history-feedback').textContent=e.message;}};row.append(open,remove);list.append(row);}
}
async function initializeConversations(){try{let id=sessionStorage.getItem('baiyujing.ai.active-chat')||await conversationStore.active();let chat=id?await conversationStore.load(id):null;if(!chat){id=await conversationStore.active();chat=id?await conversationStore.load(id):null;}if(chat){currentChatId=chat.id;chatCreatedAt=chat.createdAt;chatConnection=chat.connection;chatStored=true;versions.set(chat.id,chat.version);history=chat.messages;pendingAttachments=chat.pending||[];el('ai-question').value=chat.draft||'';lastFailure=history.filter(m=>m.role!=='error').at(-1)?.role==='user';renderHistory();renderAttachments();setBusy(false);el('ai-chat-title').textContent=chat.title;el('ai-history-status').textContent='已恢复上次对话';sessionStorage.setItem('baiyujing.ai.active-chat',chat.id);}else el('ai-history-status').textContent='聊天将自动保存在此浏览器';}catch(error){historyStorageError(error);}}
el('ai-question').addEventListener('input',()=>{clearTimeout(draftTimer);draftTimer=setTimeout(persistDraft,300);});window.addEventListener('pagehide',()=>{clearTimeout(draftTimer);persistDraft();});
el('ai-history-open').onclick=async()=>{try{el('ai-history-feedback').textContent='';await showConversationList();el('ai-history-dialog').showModal();}catch(e){el('ai-history-feedback').textContent=e.message;}};
el('ai-history-new').onclick=async()=>{await clearHistory();el('ai-history-dialog').close();};
el('ai-history-export').onclick=async()=>{try{await persistConversation();const data=await conversationStore.export(),url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='白玉京聊天备份-'+new Date().toISOString().slice(0,10)+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);el('ai-history-feedback').textContent='已导出 '+data.conversations.length+' 个对话，不包含 AI 配置密钥';}catch(e){el('ai-history-feedback').textContent=e.message;}};
el('ai-history-import').onclick=()=>el('ai-history-file').click();el('ai-history-file').onchange=async()=>{try{const file=el('ai-history-file').files[0];if(!file)return;const count=await conversationStore.import(JSON.parse(await file.text()));await showConversationList();el('ai-history-feedback').textContent='已导入 '+count+' 个对话，可选择任意已配置 AI 继续';}catch(e){el('ai-history-feedback').textContent='导入失败：'+e.message;}finally{el('ai-history-file').value='';}};
let pendingAttachments=[],attachmentBusy=false,attachmentRevision=0;
function renderAttachments(){el('ai-attachments').replaceChildren();if(!pendingAttachments.length)el('ai-attachment-status').textContent='';for(const item of pendingAttachments){const card=document.createElement('div');card.className='ai-file-chip';if(item.preview){const img=document.createElement('img');img.src=item.preview;img.alt=item.name;card.append(img);}const title=document.createElement('span');title.textContent=item.name;card.append(title);const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.setAttribute('aria-label','移除附件 '+item.name);remove.onclick=()=>{pendingAttachments=pendingAttachments.filter(x=>x.id!==item.id);renderAttachments();persistPending();};card.append(remove);el('ai-attachments').append(card);}}
async function addFiles(files){
  if(controller||attachmentBusy)return;const batch=[...files];if(!batch.length)return;
  if(batch.length+pendingAttachments.length>MAX_FILES){el('ai-attachment-status').textContent='每条消息最多添加 '+MAX_FILES+' 个附件';return;}
  const revision=attachmentRevision;attachmentBusy=true;el('ai-send').disabled=true;el('ai-add-files').disabled=true;el('ai-attachment-status').textContent='正在读取附件…';
  try{const prepared=[];for(const file of batch)prepared.push(await prepareAttachment(file,active()));if(revision!==attachmentRevision)return;const next=[...pendingAttachments,...prepared];if(new TextEncoder().encode(JSON.stringify(next.map(item=>item.parts))).length>MAX_REQUEST_BYTES)throw Error('附件总量过大，请减少附件');pendingAttachments=next;renderAttachments();await persistPending();el('ai-attachment-status').textContent='已添加 '+next.length+' 个附件，点击发送后交给当前模型。文档按文字读取，PDF 和图片保留画面。';}
  catch(error){if(revision===attachmentRevision)el('ai-attachment-status').textContent=error.message;}
  finally{attachmentBusy=false;el('ai-send').disabled=!!controller;el('ai-add-files').disabled=!!controller;el('ai-files').value='';}
}
el('ai-add-files').onclick=()=>el('ai-files').click();el('ai-files').onchange=()=>addFiles(el('ai-files').files);
el('ai-question').addEventListener('paste',event=>{if(event.clipboardData?.files.length){event.preventDefault();addFiles(event.clipboardData.files);}});
el('ai-compose').addEventListener('dragover',event=>{if([...event.dataTransfer.types].includes('Files'))event.preventDefault();});
el('ai-compose').addEventListener('drop',event=>{if(event.dataTransfer.files.length){event.preventDefault();addFiles(event.dataTransfer.files);}});

let loginPolling=null,loginStartedAt=0,loginPending=false,chatgptInfo=null;
function stopLoginPolling(){clearInterval(loginPolling);loginPolling=null;loginPending=false;}
function chatgptURL(suffix){return endpointURL(el('ai-endpoint').value,'chat').base+suffix;}
async function chatgptRequest(suffix,body){return requestJSON(chatgptURL(suffix),{key:el('ai-key').value.trim(),body,signal:AbortSignal.timeout(30000)});}
async function refreshChatGPTStatus(){
  const data=await chatgptRequest('/status');chatgptInfo=data;
  el('ai-account').replaceChildren(new Option('添加新账号',''),...data.accounts.map(a=>new Option(a.label+(a.connected?'（已连接）':'（需登录）'),a.id)));
  el('ai-account').value=data.active||'';
  el('ai-account-status').textContent=data.connected?(data.planEnabled?'已连接：'+data.label+' · 正在使用 ChatGPT 套餐'+(data.rememberUntil?' · 保持至 '+new Date(data.rememberUntil).toLocaleString('zh-CN'):''):'账号已登录，但尚未授权使用套餐。请重新登录授权。'):(data.error||(loginPending?'请在官方页面完成登录和授权，完成后返回这里刷新状态。':'尚未登录，请使用下方官方授权按钮。'));
  if(loginPending&&data.connected){stopLoginPolling();el('ai-continue-login').hidden=true;if(data.planEnabled&&!localStorage.getItem('baiyujing.ai.welcome.'+data.active)){localStorage.setItem('baiyujing.ai.welcome.'+data.active,'1');el('ai-plan-welcome').showModal();}}
  return data;
}
el('ai-chatgpt-status').onclick=async()=>{try{if(!el('ai-key').value){el('ai-account-status').textContent='请点击 Continue with ChatGPT，确认本机连接后登录。';return;}await allowEndpoint(readConfig());await refreshChatGPTStatus();}catch(e){el('ai-account-status').textContent=e.message;}};
async function startOfficialLogin(){
  const button=el('ai-chatgpt-login'),message=el('ai-account-status');button.disabled=true;button.textContent='正在准备登录…';message.classList.remove('error');message.textContent='正在连接本机服务，准备官方登录页…';el('ai-continue-login').hidden=true;
  try{
    const c=readConfig();if(c.provider!=='chatgpt'||c.endpoint!==seed.profiles.chatgpt.endpoint)throw Error('请先选择 ChatGPT 账号连接方式');if(!await ensureChatGPTConnection(c))return;const key=el('ai-key').value.trim();
    await beginChatGPTLogin({key,accountId:el('ai-account').value,returnURL:location.href,
      grantAccess:()=>Promise.resolve(),requestStart:async body=>{try{return await chatgptRequest('/auth/start',{...body,rememberDays:c.rememberDays});}catch(error){if(error.message.includes('无法连接接口'))throw Error('无法连接本机服务。请先双击本地连接包中的“启动AI连接.cmd”；如果已启动，请检查浏览器是否允许访问本机网络。');throw error;}},
      saveDraft:()=>{persistConnection(c,key);sessionStorage.setItem('baiyujing.ai.login-draft',JSON.stringify({config:c,key,createdAt:Date.now()}));},
      showLink:url=>{el('ai-continue-login').href=url;el('ai-continue-login').hidden=false;},
      navigate:url=>location.assign(url),
      openExtensionTab:location.protocol==='chrome-extension:'&&globalThis.chrome?.tabs?.create?url=>chrome.tabs.create({url}):undefined
    });
    message.textContent='请在 OpenAI 官方页面完成登录和授权，完成后返回这里刷新状态。';loginPending=true;loginStartedAt=Date.now();clearInterval(loginPolling);loginPolling=setInterval(async()=>{if(!el('ai-config').open||el('ai-provider').value!=='chatgpt'||Date.now()-loginStartedAt>600000){stopLoginPolling();return;}try{await refreshChatGPTStatus();}catch{}},3000);
  }catch(e){message.classList.add('error');message.textContent=redactError(e.message,el('ai-key').value.trim());message.scrollIntoView({block:'nearest'});}
  finally{button.disabled=false;button.textContent='Continue with ChatGPT';}
};
el('ai-chatgpt-login').onclick=startOfficialLogin;
let pairPolling=null;
function persistConnection(config,token,expiresAt=Date.now()+(config.rememberDays||7)*86400000){
  const item={key:token,remember:true,expiresAt};keys[secretID(config)]=item;
  for(const storage of [localStorage,sessionStorage]){const values=JSON.parse(storage.getItem(SECRETS)||'{}');values[secretID(config)]=item;storage.setItem(SECRETS,JSON.stringify(values));}
}
function clearConnection(config){delete keys[secretID(config)];for(const storage of [localStorage,sessionStorage]){const values=JSON.parse(storage.getItem(SECRETS)||'{}');delete values[secretID(config)];storage.setItem(SECRETS,JSON.stringify(values));}el('ai-key').value='';}
function acceptConnection(config,token,expiresAt){
  if(typeof token!=='string'||token.length<40)throw Error('本机连接响应无效');settings.profiles.chatgpt={...settings.profiles.chatgpt,...config};persistConnection(config,token,expiresAt);localStorage.setItem(SETTINGS,JSON.stringify(settings));el('ai-key').value=token;
  sessionStorage.removeItem('baiyujing.ai.pair-draft');clearInterval(pairPolling);pairPolling=null;
}
async function redeemConnection(attempt){
  return requestJSON(endpointURL(attempt.config.endpoint).base+'/pair/redeem',{body:{state:attempt.state,verifier:attempt.verifier},signal:AbortSignal.timeout(15000)});
}
async function ensureChatGPTConnection(c){
  if(el('ai-key').value){try{await chatgptRequest('/status');return true;}catch(e){if(!e.message.includes('HTTP 401'))throw e;el('ai-key').value='';delete keys[secretID(c)];}}
  await allowEndpoint(c);
  await checkLoginService(endpointURL(c.endpoint).base,{signal:AbortSignal.timeout(10000)});
  const attempt=await createConnectionAttempt(c,location.href);sessionStorage.setItem('baiyujing.ai.pair-draft',JSON.stringify(attempt));
  el('ai-account-status').textContent='请在本机确认页点击“允许本机连接并继续”，之后将自动进入官方登录。';
  if(location.protocol==='chrome-extension:'&&globalThis.chrome?.tabs?.create){
    await chrome.tabs.create({url:attempt.url});clearInterval(pairPolling);
    pairPolling=setInterval(async()=>{if(Date.now()-attempt.createdAt>600000||el('ai-provider').value!=='chatgpt'){clearInterval(pairPolling);pairPolling=null;return;}try{const result=await redeemConnection(attempt);if(el('ai-provider').value!=='chatgpt')return;acceptConnection(c,result.token,result.expiresAt);await startOfficialLogin();}catch{}},2000);
  }else location.assign(attempt.url);
  return false;
}
el('ai-account').onchange=async()=>{if(!el('ai-account').value)return;try{const data=await chatgptRequest('/auth/select',{accountId:el('ai-account').value});await clearHistory();el('ai-model').value='';catalog=[];el('ai-model-options').replaceChildren();await refreshChatGPTStatus();if(!data.connected)el('ai-account-status').textContent='已选择已保存的账号，请点击 Continue with ChatGPT 重新登录。';}catch(e){el('ai-account-status').textContent=e.message;}};
el('ai-chatgpt-logout').onclick=async()=>{try{stopLoginPolling();const c=readConfig(),data=await chatgptRequest('/auth/logout',{});await clearHistory();clearConnection(c);el('ai-account').replaceChildren(new Option('添加新账号',''));settings.profiles.chatgpt.accountId='';settings.profiles.chatgpt.accountLabel='';localStorage.setItem(SETTINGS,JSON.stringify(settings));el('ai-account-status').textContent=data.message;}catch(e){el('ai-account-status').textContent=e.message;}};
el('ai-config').addEventListener('close',stopLoginPolling);
el('ai-plan-understood').onclick=()=>el('ai-plan-welcome').close();

el('ai-provider').onchange=fillConfig;el('ai-model').oninput=()=>{el('ai-model-options').value=el('ai-model').value;modelMeta('');};el('ai-model-options').onchange=()=>{el('ai-model').value=el('ai-model-options').value;modelMeta('');};
el('ai-key').addEventListener('input',()=>status(''));
el('ai-endpoint').addEventListener('input',()=>{el('ai-key').value='';el('ai-remember-key').checked=false;catalog=[];el('ai-model-options').replaceChildren();status('地址已变更，请填写该接口对应的密钥。');});
el('ai-key-show').onclick=()=>{const show=el('ai-key').type==='password';el('ai-key').type=show?'text':'password';el('ai-key-show').textContent=show?'隐藏密钥':'显示密钥';};
el('ai-config-form').onsubmit=async e=>{e.preventDefault();try{const c=readConfig();endpointURL(c.endpoint,c.protocol);if(!c.model)throw Error('请填写模型 ID');if(c.provider==='local'&&!el('ai-key').value.trim())throw Error('请填写已有桥接的本地连接密钥');if(c.provider==='chatgpt'&&!el('ai-key').value.trim())throw Error('请先点击 Continue with ChatGPT 完成本机连接和账号登录');await allowEndpoint(c);if(c.provider==='chatgpt'){const info=await refreshChatGPTStatus();if(!info.connected||!info.planEnabled||info.active!==c.accountId)throw Error('请先完成 ChatGPT 账号登录并允许套餐使用');await chatgptRequest('/auth/retention',{rememberDays:c.rememberDays});}const id=secretID(c),newKeys={...keys,[id]:{key:el('ai-key').value.trim(),remember:c.provider==='chatgpt'?true:el('ai-remember-key').checked,...(c.provider==='chatgpt'?{expiresAt:Date.now()+c.rememberDays*86400000}:{})}};const next=structuredClone(settings);next.provider=c.provider;next.profiles[c.provider]={...c,models:catalog};const changed=['provider','endpoint','model','protocol','effort','webSearch','accountId'].some(k=>active()[k]!==c[k])||keyFor(c)!==newKeys[id].key;localStorage.setItem(SETTINGS,JSON.stringify(next));localStorage.setItem(SECRETS,JSON.stringify(Object.fromEntries(Object.entries(newKeys).filter(([,x])=>x.remember))));sessionStorage.setItem(SECRETS,JSON.stringify(Object.fromEntries(Object.entries(newKeys).filter(([,x])=>!x.remember))));settings=next;keys=newKeys;if(changed)await clearHistory();updateHeader();el('ai-config').close();toast('AI 连接已保存，现在可以提问');}catch(error){status(error.message);}};
el('ai-load-models').onclick=async()=>{const button=el('ai-load-models');try{const c=readConfig();await allowEndpoint(c);button.disabled=true;status('正在获取模型…');const data=await requestJSON(endpointURL(c.endpoint,c.protocol).models,{key:el('ai-key').value.trim(),signal:AbortSignal.timeout(60000)});if(JSON.stringify(readConfig())!==JSON.stringify(c)){status('设置已改变，请重新获取模型');return;}catalog=(Array.isArray(data.data)?data.data:Array.isArray(data.models)?data.models:[]).map(normalizeModel).filter(Boolean);if(!catalog.length)throw Error('接口没有提供模型列表，可手动填写模型 ID');if(!catalog.some(m=>m.id===el('ai-model').value))el('ai-model').value=catalog[0].id;fillModelOptions();modelMeta(c.effort||'');status('已获取 '+catalog.length+' 个模型，打开“选择模型”可查看全部。');}catch(error){status(redactError(error.message,el('ai-key').value.trim()));}finally{button.disabled=false;}};
el('ai-forget-key').onclick=()=>{try{const id=secretID(readConfig());delete keys[id];for(const storage of [localStorage,sessionStorage]){const values=JSON.parse(storage.getItem(SECRETS)||'{}');delete values[id];storage.setItem(SECRETS,JSON.stringify(values));}el('ai-key').value='';el('ai-remember-key').checked=false;status('当前接口的已存密钥已清除');}catch{status('请先填写有效的 API 地址');}};
el('ai-open-config').onclick=openConfig;el('ai-setup').onclick=openConfig;el('ai-settings-link').onclick=()=>{el('settings-dialog').close();openConfig();};
el('ai-proxy-settings-link').onclick=()=>{el('settings-dialog').close();openConfig();el('ai-proxy-settings').scrollIntoView({block:'start'});};
el('ai-new').onclick=clearHistory;el('ai-stop').onclick=()=>controller?.abort();el('ai-retry').onclick=()=>ask('',true);el('ai-dialog').addEventListener('close',()=>controller?.abort());
el('ai-compose').onsubmit=e=>{e.preventDefault();ask(el('ai-question').value);};el('ai-question').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();ask(el('ai-question').value);}};
const originalSearch=el('search').onsubmit;el('search').onsubmit=e=>{if(searchMode==='search')return originalSearch(e);e.preventDefault();ask(el('search').querySelector('input').value);};
document.querySelectorAll('[data-search-mode]').forEach(button=>button.onclick=()=>{searchMode=button.dataset.searchMode;document.querySelectorAll('[data-search-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));const input=el('search').querySelector('input');input.placeholder=searchMode==='ai'?'向白玉京 AI 提问…':'搜索或输入网址';input.setAttribute('aria-label',input.placeholder);el('search').querySelector('button').setAttribute('aria-label',searchMode==='ai'?'向 AI 提问':'搜索');if(searchMode==='ai'){conversationReady.then(()=>{if(!el('ai-dialog').open)el('ai-dialog').showModal();el('ai-question').focus();});}else input.focus();});updateHeader();renderHistory();conversationReady=initializeConversations();
try{
  const draft=JSON.parse(sessionStorage.getItem('baiyujing.ai.login-draft')||'null');
  if(draft?.config?.provider==='chatgpt'&&draft.config.endpoint===seed.profiles.chatgpt.endpoint&&typeof draft.key==='string'&&Date.now()-draft.createdAt<600000){
    settings.profiles.chatgpt={...seed.profiles.chatgpt,...draft.config};keys[secretID(draft.config)]||={key:draft.key,remember:true,expiresAt:Date.now()+(draft.config.rememberDays||7)*86400000};el('ai-provider').value='chatgpt';fillConfig();el('ai-config').showModal();loginPending=true;refreshChatGPTStatus().catch(e=>{el('ai-account-status').textContent=e.message;});
  }sessionStorage.removeItem('baiyujing.ai.login-draft');
}catch{}

async function resumeBrowserConnection(){
  try{
    const attempt=JSON.parse(sessionStorage.getItem('baiyujing.ai.pair-draft')||'null');
    if(!attempt||attempt.config?.provider!=='chatgpt'||attempt.config.endpoint!==seed.profiles.chatgpt.endpoint||Date.now()-attempt.createdAt>600000)return;
    if(new URLSearchParams(location.hash.slice(1)).get('byj-connect')!==attempt.state)return;
    window.history.replaceState(null,'',location.pathname+location.search);
    settings.profiles.chatgpt={...seed.profiles.chatgpt,...attempt.config};el('ai-provider').value='chatgpt';fillConfig();if(!el('ai-config').open)el('ai-config').showModal();
    const result=await redeemConnection(attempt);acceptConnection(attempt.config,result.token,result.expiresAt);await startOfficialLogin();
  }catch(e){el('ai-account-status').classList.add('error');el('ai-account-status').textContent=e.message;}
}
resumeBrowserConnection();
