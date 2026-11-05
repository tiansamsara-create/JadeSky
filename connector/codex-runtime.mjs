import {stat} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
const run=promisify(execFile);
export async function resolveCodexBinary(recorded,{override=process.env.CODEX_BIN,lookup=async()=>{
  try{const {stdout}=await run(process.platform==='win32'?path.join(process.env.SystemRoot||'C:/Windows','System32/where.exe'):'which',[process.platform==='win32'?'codex.exe':'codex'],{windowsHide:true,timeout:5000,maxBuffer:20000});return stdout.trim().split(/\r?\n/);}catch{return [];}
}}={}){
  const exists=async file=>{try{return path.isAbsolute(file||'')&&(await stat(file)).isFile();}catch{return false;}};
  if(override){if(await exists(override))return override;throw Error('CODEX_BIN 指定的 Codex 程序不存在，请更新该路径。');}
  // The installed command tracks desktop/CLI upgrades; old bridge metadata does not.
  for(const file of await lookup())if(await exists(file))return file;
  if(await exists(recorded))return recorded;
  throw Error('未找到 Codex 可执行程序。已有桥接的程序路径已失效，请安装或更新 Codex CLI，并重新启动连接层。');
}
