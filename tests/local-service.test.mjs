import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {checkLoginService,connectorOrigin,migrateChatGPTEndpoint} from '../web/local-service.mjs';
test('迁移旧登录端口，同时保留自定义连接和原有本地来源',()=>{
  assert.equal(migrateChatGPTEndpoint('http://127.0.0.1:17654/siwc','https://example.com'),'http://127.0.0.1:17655/siwc');
  assert.equal(connectorOrigin('http://localhost:17655/'),'http://localhost:17655');
  assert.equal(connectorOrigin('chrome-extension://example/index.html'),'http://127.0.0.1:17655');
  assert.equal(migrateChatGPTEndpoint('http://127.0.0.1:17700/siwc','https://example.com'),'http://127.0.0.1:17700/siwc');
});
test('登录检查区分其他桥接、离线服务和真正的白玉京服务',async()=>{
  let mode='bridge';
  const server=http.createServer((req,res)=>{
    assert.equal(req.url,'/siwc/pair/health');assert.equal(req.headers.authorization,undefined);
    res.writeHead(mode==='bridge'?401:200,{'Content-Type':'application/json'});
    res.end(JSON.stringify(mode==='bridge'?{error:{message:'Invalid local bridge key'}}:mode==='false-positive'?{pairing:true}:{service:'baiyujing-browser-connector',pairing:true}));
  });server.listen(0,'127.0.0.1');await once(server,'listening');
  const endpoint='http://127.0.0.1:'+server.address().port+'/siwc';
  try{
    await assert.rejects(checkLoginService(endpoint),/不是白玉京登录服务/);
    mode='false-positive';await assert.rejects(checkLoginService(endpoint),/不是白玉京登录服务/);
    mode='ready';assert.equal((await checkLoginService(endpoint)).pairing,true);
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  await assert.rejects(checkLoginService(endpoint),/无法连接白玉京登录服务/);
});
