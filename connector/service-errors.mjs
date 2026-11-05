const recovery={
  subscription_sharing_usage_limit_exceeded:[429,'已达到当前 ChatGPT 套餐或白玉京的额度上限。请在官方用量设置查看限制；无需重新登录。','usage'],
  subscription_sharing_usage_unavailable:[503,'暂时无法查询 ChatGPT 用量，请稍后重试。登录信息已保留。','retry'],
  subscription_sharing_user_unavailable:[503,'账号服务暂时不可用，请稍后重试。','retry'],
  subscription_sharing_user_not_eligible:[403,'当前账号、工作区或策略不支持此项套餐授权。可选择其他账号或自定义 API。','configure'],
  subscription_sharing_unsupported_capability:[400,'所选模型不支持这项输入或参数，请调整模型、附件或思考设置。','configure'],
  subscription_sharing_route_not_supported:[403,'当前套餐授权不支持这条请求路径，请检查连接配置。','configure'],
  subscription_sharing_invalid_user:[401,'官方无法验证当前账号授权，请检查账号与授权状态。','signin'],
  chatpass_v2_scope_not_authorized:[403,'当前应用未获得所需套餐权限，请在设置中重新授权套餐使用。','consent'],
  chatpass_v2_invalid_authorization_context:[403,'应用的套餐授权上下文无效，请检查所选账号与应用注册。','consent'],
  invalid_grant:[401,'登录续期凭证已失效，请重新登录。','signin'],
  invalid_client:[400,'官方不接受当前应用注册编号，请重新选择账号或添加账号。','configure']
};
export const terminalRefreshCodes=new Set(['invalid_grant','invalid_refresh_token','token_expired','refresh_token_expired','refresh_token_invalidated','refresh_token_reused']);
export class ServiceError extends Error{
  constructor(message,{status=502,code='',requestId='',param='',action='',retryAfter=null}={}){super(message);Object.assign(this,{status,code,requestId,param,action,retryAfter});}
  toJSON(){return {message:this.message,code:this.code,requestId:this.requestId,param:this.param,action:this.action,retryAfter:this.retryAfter};}
}
export function responseError(body,status=502,headers,secret=''){
  const error=body?.error,code=typeof error==='string'?error:error?.code||body?.code||'',known=recovery[code];
  let message=known?.[1]||(typeof error==='string'?error:error?.message)||body?.detail||body?.message||'官方请求失败';
  if(typeof message!=='string')message='官方请求失败';
  if(secret)message=message.split(secret).join('[已隐藏凭证]');
  message=message.replace(/Bearer\s+\S+/gi,'Bearer [已隐藏凭证]').slice(0,350);
  const retry=headers?.get?.('retry-after'),requestId=headers?.get?.('x-request-id')||headers?.get?.('request-id')||'';
  return new ServiceError(message,{status:status===502&&known?known[0]:status,code,requestId,param:error?.param||'',action:known?.[2]||(status===429?'retry':status===401?'signin':''),retryAfter:retry&&Number.isFinite(Number(retry))?Math.max(0,Number(retry)):null});
}
