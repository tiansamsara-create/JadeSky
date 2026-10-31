import test from 'node:test';import assert from 'node:assert/strict';import {once} from 'node:events';
import {createConnectionAttempt} from '../web/browser-connection.mjs';
import {BrowserPairing} from '../connector/browser-pairing.mjs';
import {createConnector} from '../connector/connector.mjs';
import {request as rawRequest} from 'node:http';
function navigate(url,{method='GET',body,headers={}}={}){return new Promise((resolve,reject)=>{const req=rawRequest(url,{method,headers:{'Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document',...headers}},res=>{let text='';res.setEncoding('utf8');res.on('data',chunk=>text+=chunk);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,text}));});req.on('error',reject);req.end(body);});}
test('确认页面允许浏览器保留真实来源，完整表单确认、跳回与兑换，不接受空来源或重放',async()=>{
  const port=17662,origin='http://127.0.0.1:'+port,server=createConnector({port,pairing:new BrowserPairing({port}),chatgptAuth:{status:async()=>({connected:false})}});server.listen(port,'127.0.0.1');await once(server,'listening');
  try{
    const attempt=await createConnectionAttempt({provider:'chatgpt',endpoint:origin+'/siwc'},origin+'/'),page=await navigate(attempt.url);
    assert.equal(page.status,200);assert.equal(page.headers['referrer-policy'],'strict-origin');assert.match(page.headers['content-security-policy'],/frame-ancestors 'none'/);
    const csrf=/name="csrf" value="([^"]+)"/.exec(page.text)[1],body=new URLSearchParams({state:attempt.state,csrf}).toString();
    const blocked=await navigate(origin+'/connect/approve',{method:'POST',headers:{Origin:'null','Content-Type':'application/x-www-form-urlencoded'},body});assert.equal(blocked.status,403);assert.match(blocked.headers['content-type'],/text\/html/);assert.match(blocked.text,/返回白玉京重新登录/);
    const forged=await navigate(origin+'/connect/approve',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({state:attempt.state,csrf:'forged'}).toString()});assert.equal(forged.status,403);
    const approved=await navigate(origin+'/connect/approve',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body});assert.equal(approved.status,303);assert.equal(approved.headers.location,origin+'/#byj-connect='+attempt.state);assert.equal(approved.headers['referrer-policy'],'no-referrer');
    const redeemed=await fetch(origin+'/siwc/pair/redeem',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({state:attempt.state,verifier:attempt.verifier})});assert.equal(redeemed.status,200);
    const replay=await navigate(origin+'/connect/approve',{method:'POST',headers:{Origin:origin},body});assert.equal(replay.status,403);assert.match(replay.text,/已过期/);
  }finally{server.closeAllConnections();server.close();}
});
test('本机连接必须点击确认，校验来源及 PKCE，只能兑换一次并会过期',async()=>{
  let now=100000;const pairing=new BrowserPairing({now:()=>now}),attempt=await createConnectionAttempt({provider:'chatgpt',endpoint:'http://127.0.0.1:17655/siwc'},'http://127.0.0.1:17655/');
  assert(!attempt.url.includes(attempt.verifier));const page=pairing.begin(new URL(attempt.url).searchParams),csrf=/name="csrf" value="([^"]+)"/.exec(page)[1];
  const proof={state:attempt.state,verifier:attempt.verifier},origin='http://127.0.0.1:17655';
  assert.throws(()=>pairing.redeem(proof,origin));assert.throws(()=>pairing.approve(new URLSearchParams({state:attempt.state,csrf}),'https://evil.example'));
  pairing.approve(new URLSearchParams({state:attempt.state,csrf}),origin);assert.throws(()=>pairing.redeem({...proof,verifier:'wrong'},origin));assert.throws(()=>pairing.redeem(proof,'https://evil.example'));
  const {token}=pairing.redeem(proof,origin);assert(pairing.verify('Bearer '+token,origin));assert(!pairing.verify('Bearer '+token,'https://evil.example'));assert.throws(()=>pairing.redeem(proof,origin));now+=7*86400000+1;assert(!pairing.verify('Bearer '+token,origin));
});
test('ChatGPT 连接无需 Codex 桥接，未确认仍被拒绝',async()=>{
  const port=17660,pairing=new BrowserPairing({port}),origin='http://127.0.0.1:'+port;let upstreamCalls=0;
  const server=createConnector({port,pairing,fetcher:async()=>{upstreamCalls++;throw Error('bridge offline');},chatgptAuth:{status:async()=>({connected:false,accounts:[]})}});server.listen(port,'127.0.0.1');await once(server,'listening');
  try{
    assert.equal((await fetch(origin+'/siwc/pair/health',{headers:{Origin:origin}})).status,200);assert.equal((await fetch(origin+'/siwc/status')).status,401);
    const attempt=await createConnectionAttempt({provider:'chatgpt',endpoint:origin+'/siwc'},origin+'/'),page=await fetch(attempt.url,{headers:{'Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document'}});
    // Node fetch overrides Sec-Fetch-Mode; browser-only navigation is separately enforced.
    assert.equal(page.status,403);
    const html=pairing.begin(new URL(attempt.url).searchParams),csrf=/name="csrf" value="([^"]+)"/.exec(html)[1];pairing.approve(new URLSearchParams({state:attempt.state,csrf}),origin);
    const result=await fetch(origin+'/siwc/pair/redeem',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({state:attempt.state,verifier:attempt.verifier})});assert.equal(result.status,200);
    const {token}=await result.json();const status=await fetch(origin+'/siwc/status',{headers:{Origin:origin,Authorization:'Bearer '+token}});assert.equal(status.status,200);assert.equal(upstreamCalls,0);
  }finally{server.closeAllConnections();server.close();}
});

test('localhost 主页可完成同端口本机确认，其他端口仍被拒绝',async()=>{
 const port=17655,pairing=new BrowserPairing({port}),attempt=await createConnectionAttempt({provider:'chatgpt',endpoint:'http://localhost:'+port+'/siwc'},'http://localhost:'+port+'/');
 const html=pairing.begin(new URL(attempt.url).searchParams),csrf=/name="csrf" value="([^"]+)"/.exec(html)[1],params=new URLSearchParams({state:attempt.state,csrf});
 assert.throws(()=>pairing.approve(params,'http://localhost:17654'),/有效的本机来源/);
 assert.equal(pairing.approve(params,'http://localhost:'+port),'http://localhost:'+port+'/#byj-connect='+attempt.state);
 const proof=pairing.redeem({state:attempt.state,verifier:attempt.verifier},'http://localhost:'+port);assert(pairing.verify('Bearer '+proof.token,'http://localhost:'+port));
});
