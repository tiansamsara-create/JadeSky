function inline(node,text){
  const pattern=/(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>"'）\]】]+)/g;let last=0;
  for(const match of text.matchAll(pattern)){node.append(document.createTextNode(text.slice(last,match.index)));const token=match[0];let item;
    if(token.startsWith('`')){item=document.createElement('code');item.textContent=token.slice(1,-1);}
    else if(token.startsWith('**')){item=document.createElement('strong');item.textContent=token.slice(2,-2);}
    else{item=document.createElement('a');const link=/^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);item.textContent=link?link[1]:token;item.href=link?link[2]:token;item.target='_blank';item.rel='noopener noreferrer';}
    node.append(item);last=match.index+token.length;
  }node.append(document.createTextNode(text.slice(last)));
}
export function renderMarkdown(node,text){
  const lines=String(text).replace(/\r\n/g,'\n').split('\n');let i=0;
  while(i<lines.length){const line=lines[i++];if(!line.trim())continue;
    if(/^```/.test(line)){const wrapper=document.createElement('div');wrapper.className='ai-code-block';const header=document.createElement('div');const language=document.createElement('span');language.textContent=line.slice(3).trim()||'代码';const copy=document.createElement('button');copy.type='button';copy.textContent='复制';header.append(language,copy);const pre=document.createElement('pre'),code=document.createElement('code');let body=[];while(i<lines.length&&!/^```/.test(lines[i]))body.push(lines[i++]);if(i<lines.length)i++;code.textContent=body.join('\n');pre.append(code);copy.onclick=async()=>{try{await navigator.clipboard.writeText(code.textContent);copy.textContent='已复制';setTimeout(()=>copy.textContent='复制',1800);}catch{copy.textContent='请手动选择复制';}};wrapper.append(header,pre);node.append(wrapper);continue;}
    const heading=/^(#{1,4})\s+(.+)$/.exec(line);if(heading){const h=document.createElement('h'+Math.min(heading[1].length+1,5));inline(h,heading[2]);node.append(h);continue;}
    if(/^\s*(?:[-*]|\d+\.)\s+/.test(line)){const ordered=/^\s*\d+\./.test(line),list=document.createElement(ordered?'ol':'ul');let current=line;do{const li=document.createElement('li');inline(li,current.replace(/^\s*(?:[-*]|\d+\.)\s+/,''));list.append(li);if(i>=lines.length||!(ordered?/^\s*\d+\.\s+/:/^\s*[-*]\s+/).test(lines[i]))break;current=lines[i++];}while(true);node.append(list);continue;}
    const block=document.createElement(line.startsWith('> ')?'blockquote':'p');inline(block,line.replace(/^> /,''));node.append(block);
  }
}
