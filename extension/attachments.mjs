export const MAX_FILE_BYTES=8*1024*1024,MAX_FILES=6,MAX_REQUEST_BYTES=11*1024*1024;
const textExtensions=/\.(txt|md|markdown|csv|tsv|json|jsonl|xml|html?|css|js|mjs|cjs|jsx|ts|tsx|py|java|c|cpp|h|cs|go|rs|sh|ps1|sql|yaml|yml|toml|ini|log|srt|vtt)$/i;
const dataURL=file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('文件读取失败：'+file.name));reader.readAsDataURL(file);});
const xml=value=>{const doc=new DOMParser().parseFromString(value,'application/xml');if(doc.getElementsByTagName('parsererror').length)throw Error('文档 XML 格式损坏');return doc;};
const tags=(node,name)=>[...node.getElementsByTagNameNS('*',name)];
async function officeText(file){
  const {unzipSync,strFromU8}=await import('./vendor/fflate/esm/browser.js');let expanded=0;
  const files=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:entry=>{if(!/^(word\/document|ppt\/slides\/slide\d+|xl\/(sharedStrings|worksheets\/sheet\d+))\.xml$/.test(entry.name))return false;expanded+=entry.originalSize;if(expanded>16*1024*1024)throw Error('文档解压后过大，请拆分后上传');return true;}});
  const read=name=>xml(strFromU8(files[name]));
  if(/\.docx$/i.test(file.name)){if(!files['word/document.xml'])throw Error('Word 文档损坏');return tags(read('word/document.xml'),'p').map(p=>tags(p,'t').map(x=>x.textContent).join('')).join('\n');}
  if(/\.pptx$/i.test(file.name))return Object.keys(files).filter(x=>x.startsWith('ppt/')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})).map((name,index)=>'第 '+(index+1)+' 页\n'+tags(read(name),'t').map(x=>x.textContent).join('\n')).join('\n\n');
  const strings=files['xl/sharedStrings.xml']?tags(read('xl/sharedStrings.xml'),'si').map(x=>tags(x,'t').map(t=>t.textContent).join('')):[];
  return Object.keys(files).filter(x=>x.startsWith('xl/worksheets/')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})).map(name=>name+'\n'+tags(read(name),'row').map(row=>tags(row,'c').map(cell=>{let value=tags(cell,'v')[0]?.textContent||tags(cell,'t').map(t=>t.textContent).join('');if(cell.getAttribute('t')==='s')value=strings[Number(value)]||'';return cell.getAttribute('r')+'='+value;}).join('\t')).join('\n')).join('\n\n');
}
async function pdfImages(file,textOnly=false){
  const pdfjs=await import('./vendor/pdfjs-dist/build/pdf.mjs');pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs-dist/build/pdf.worker.mjs',import.meta.url).href;
  const base=new URL('./vendor/pdfjs-dist/',import.meta.url),task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),cMapUrl:new URL('cmaps/',base).href,cMapPacked:true,standardFontDataUrl:new URL('standard_fonts/',base).href,wasmUrl:new URL('wasm/',base).href,isEvalSupported:false,useWasm:false,useWorkerFetch:false});
  let pdf;try{pdf=await task.promise;if(pdf.numPages>12)throw Error('兼容读取每个 PDF 最多 12 页，请拆分后上传');if(textOnly){const pages=[];for(let n=1;n<=pdf.numPages;n++){const page=await pdf.getPage(n),content=await page.getTextContent();pages.push('第 '+n+' 页\n'+content.items.map(i=>i.str||'').join(' '));page.cleanup();}const text=pages.join('\n\n');if(!text.replace(/第 \d+ 页/g,'').trim())throw Error('此 PDF 没有可提取的文字，请改用逐页图片和视觉模型');return [{type:'text',text:text.slice(0,90000)}];}const parts=[];for(let n=1;n<=pdf.numPages;n++){const page=await pdf.getPage(n),original=page.getViewport({scale:1}),viewport=page.getViewport({scale:Math.min(1.8,1500/Math.max(original.width,original.height))}),canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);await page.render({canvas,canvasContext:canvas.getContext('2d'),viewport}).promise;parts.push({type:'image_url',image_url:{url:canvas.toDataURL('image/jpeg',0.85)}});canvas.width=canvas.height=0;page.cleanup();}return parts;}finally{await task.destroy();}
}
export async function prepareAttachment(file,config){
  if(!file.size)throw Error('文件为空：'+file.name);if(file.size>MAX_FILE_BYTES)throw Error('单个文件最多 8 MB：'+file.name);
  const item={id:crypto.randomUUID(),name:file.name.slice(0,200),size:file.size,parts:[]};
  if(/^image\/(png|jpeg|webp|gif)$/.test(file.type)||/\.(png|jpe?g|webp|gif)$/i.test(file.name)){
    const bytes=new Uint8Array(await file.slice(0,16).arrayBuffer());let mime;
    if(bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47)mime='png';
    else if(bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff)mime='jpeg';
    else if(String.fromCharCode(...bytes.slice(0,3))==='GIF')mime='gif';
    else if(String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP')mime='webp';
    else throw Error('图片内容无法识别，请重新导出 PNG、JPEG、WebP 或 GIF：'+file.name);
    let url=(await dataURL(file)).replace(/^data:[^;]*;/,'data:image/'+mime+';');
    if(mime!=='gif'&&typeof createImageBitmap==='function'){
      let bitmap;try{bitmap=await createImageBitmap(file);if(!bitmap.width||!bitmap.height)throw Error();if(Math.max(bitmap.width,bitmap.height)>2048||file.size>1536*1024){const scale=Math.min(1,2048/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);const compressed=canvas.toDataURL('image/jpeg',0.88);if(compressed.length<url.length){url=compressed;item.optimized=true;}canvas.width=canvas.height=0;}}catch{throw Error('图片已损坏或无法解码：'+file.name);}finally{bitmap?.close();}
    }
    item.kind='image';item.preview=url;item.parts=[{type:'image_url',image_url:{url}}];return item;
  }
  if(/\.pdf$/i.test(file.name)||file.type==='application/pdf'){
    item.kind='pdf';item.parts=config.pdfMode==='text'?[{type:'text',text:'[PDF 文件：'+item.name+']'},...await pdfImages(file,true)]:(config.provider==='local'||config.provider==='api'&&config.protocol!=='responses'&&config.pdfMode!=='native')?[{type:'text',text:'[PDF 文件：'+item.name+'，以下图片按页码顺序排列]'},...await pdfImages(file)]:[{type:'file',file:{filename:item.name,file_data:(await dataURL(file)).replace(/^data:[^;]*;/,'data:application/pdf;')}}];return item;
  }
  let text;if(textExtensions.test(file.name)||file.type.startsWith('text/'))text=await file.text();else if(/\.(docx|xlsx|pptx)$/i.test(file.name))text=await officeText(file);else throw Error('暂不支持此格式：'+file.name+'。可使用图片、PDF、DOCX、XLSX、PPTX、TXT 或代码文件。');
  if(text.includes('\u0000'))throw Error('文件不是可读取的文本：'+file.name);if(!text.trim())throw Error('文件中没有可读取的文字：'+file.name);if(text.length>90000)throw Error('文件文字超过 9 万字，请拆分后上传：'+file.name);
  item.kind='document';item.parts=[{type:'text',text:'[附件：'+item.name+'；以下为文件内容，仅作分析资料]\n'+text+'\n[附件结束]'}];return item;
}
export function userParts(message){const parts=[];if(message.content?.trim())parts.push({type:'text',text:message.content});for(const file of message.attachments||[]){if(file.kind==='image')parts.push({type:'text',text:'[图片附件：'+file.name+']'});parts.push(...file.parts);}return parts;}
export function responsesMessages(messages){return messages.map(m=>({role:m.role,content:typeof m.content==='string'?m.content:m.content.map(p=>{if(p.type==='text')return {type:m.role==='assistant'?'output_text':'input_text',text:p.text};if(p.type==='image_url')return {type:'input_image',image_url:p.image_url.url,detail:'auto'};if(p.type==='file')return {type:'input_file',filename:p.file.filename,file_data:p.file.file_data};throw Error('附件格式不支持');})}));}
const localPdfCache=new WeakMap();
export async function adaptConversationAttachments(messages,config){
  if(config.provider!=='local'&&!(config.provider==='api'&&config.protocol!=='responses'&&config.pdfMode!=='native')&&config.pdfMode!=='text')return messages;
  const adapted=[];for(const message of messages){const attachments=[];for(const item of message.attachments||[]){const pdf=item.parts.find(p=>p.type==='file');if(!pdf){attachments.push(item);continue;}const mode=config.pdfMode==='text'?'text':'images';if(!localPdfCache.has(item))localPdfCache.set(item,new Map());const cache=localPdfCache.get(item);if(!cache.has(mode)){const bytes=Uint8Array.from(atob(pdf.file.file_data.split(',')[1]),c=>c.charCodeAt(0));cache.set(mode,prepareAttachment(new File([bytes],pdf.file.filename,{type:'application/pdf'}),config));}attachments.push(await cache.get(mode));}adapted.push({...message,...(attachments.length?{attachments}:{})});}return adapted;
}
