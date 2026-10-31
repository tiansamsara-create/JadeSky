export const CONNECTOR_ORIGIN='http://127.0.0.1:17655';
export function connectorOrigin(pageURL){
  const page=new URL(pageURL);
  return page.protocol==='http:'&&['127.0.0.1','localhost'].includes(page.hostname)&&page.port==='17655'?page.origin:CONNECTOR_ORIGIN;
}
export function migrateChatGPTEndpoint(endpoint,pageURL){
  return !endpoint||['http://127.0.0.1:17654/siwc','http://localhost:17654/siwc'].includes(endpoint)?connectorOrigin(pageURL)+'/siwc':endpoint;
}
export async function checkLoginService(endpoint,{fetcher=fetch,signal}={}){
  let response;
  try{response=await fetcher(endpoint.replace(/\/$/,'')+'/pair/health',{credentials:'omit',redirect:'error',cache:'no-store',signal});}
  catch{throw Error('无法连接白玉京登录服务。请运行新版“启动AI连接.cmd”，默认地址 http://127.0.0.1:17655/；并允许浏览器访问本机网络。');}
  let value;try{value=await response.json();}catch{}
  if(!response.ok||value?.service!=='baiyujing-browser-connector'||value?.pairing!==true)throw Error('该端口不是白玉京登录服务，可能被其他 AI 桥接占用。请运行新版“启动AI连接.cmd”，并使用 http://127.0.0.1:17655/。');
  return value;
}
