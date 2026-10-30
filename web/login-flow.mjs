export function officialLoginURL(value){const url=new URL(value);if(url.origin!=='https://auth.openai.com'||url.pathname!=='/api/accounts/authorize')throw Error('官方登录地址不匹配');return url.href;}
export async function beginChatGPTLogin({key,accountId,returnURL,grantAccess,requestStart,saveDraft,navigate,openExtensionTab,showLink}){
  if(!key.trim())throw Error('请先粘贴上方本机连接密钥，然后再点击登录。');
  await grantAccess();
  const result=await requestStart({accountId:accountId||undefined,returnURL});
  const url=officialLoginURL(result.url);
  saveDraft();showLink(url);
  // An ordinary webpage navigates its current tab, so no popup permission is needed.
  // An extension keeps its own tab alive and opens the login page via the browser API.
  if(openExtensionTab)await openExtensionTab(url);else navigate(url);
  return url;
}
