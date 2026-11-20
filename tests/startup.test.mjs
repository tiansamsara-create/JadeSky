import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { setImmediate as settle } from 'node:timers/promises';
import { cities, buildCapital } from '../web/capital.mjs';

const manifest=JSON.parse(await readFile('extension/manifest.json','utf8'));
const rules=JSON.parse(await readFile('extension/homepage-rules.json','utf8'));
const entry=manifest.chrome_settings_overrides.homepage;
const worker=await readFile('extension/'+manifest.background.service_worker,'utf8');
const packaged='chrome-extension://example/index.html';

test('默认启动直接走内置新标签页，主页按钮使用精确的本机地址',()=>{
  assert.equal(entry,'http://127.0.0.1:17655/?baiyujing-home');
  assert.equal(manifest.chrome_settings_overrides.startup_pages,undefined);
  assert.equal(manifest.chrome_url_overrides.newtab,'index.html');
  const rule=rules.find(r=>r.condition.urlFilter==='|'+entry+'|');
  assert.equal(rule.action.redirect.extensionPath,'/start.html');
  assert.deepEqual(rule.condition.requestMethods,['get']);
  assert.deepEqual(rule.condition.resourceTypes,['main_frame']);
  assert(manifest.host_permissions.includes('http://127.0.0.1/*'));
});

function browser(tabs) {
  const events={}, updates=[];
  const event=name=>({addListener(callback){events[name]=callback;}});
  const chrome={
    runtime:{getManifest:()=>manifest,getURL:()=>packaged,onStartup:event('startup'),onInstalled:event('install')},
    webRequest:{onCompleted:event('complete'),onErrorOccurred:event('error')},
    tabs:{query:async()=>tabs,get:async id=>tabs.find(t=>t.id===id),
      update:async(id,{url})=>{updates.push(id);tabs.find(t=>t.id===id).url=url;}},
  };
  runInNewContext(worker,{chrome,URL});
  return {events,updates};
}

test('恢复冷启动时保留正在离开的标签、本机网页、授权回调和其他网址',async()=>{
  const {events,updates}=browser([
    {id:1,url:entry,status:'complete'},
    {id:2,url:entry,pendingUrl:'https://example.org/'},
    {id:3,url:'http://127.0.0.1:17655/'},
    {id:4,url:'http://127.0.0.1:17655/siwc/callback?state=test'},
    {id:5,url:'https://baiyujing-start-tians.tiansamsara.chatgpt.site/',status:'complete'},
    {id:6,url:'http://127.0.0.1:17654/?baiyujing-home'},
  ]);
  events.startup();
  await settle();
  assert.deepEqual(updates,[1,5]);
  events.install();
  await settle();
  assert.deepEqual(updates,[1,5]);
});

test('服务未启动时可接回失败的 GET 导航，跳过 POST 和已离开入口的标签',async()=>{
  const {events,updates}=browser([{id:1,url:entry},{id:2,url:'https://example.org/'}]);
  events.complete({tabId:1,url:entry,method:'POST'});
  events.error({tabId:2,url:entry,method:'GET'});
  events.error({tabId:1,url:entry,method:'GET'});
  await settle();
  assert.deepEqual(updates,[1]);
});

test('五个观景点包含十二栋楼，三维网格可直接交给两种渲染器',()=>{
  assert.equal(new Set(cities.map(city=>city.name)).size,5);
  assert.deepEqual(cities.map(city=>city.towers.length),[4,3,2,2,1]);
  const {triangles,lines}=buildCapital();
  assert(triangles.length>0&&lines.length>0);
  assert.equal(triangles.length%21,0);
  assert.equal(lines.length%14,0);
  assert(triangles.every(Number.isFinite)&&lines.every(Number.isFinite));
});
