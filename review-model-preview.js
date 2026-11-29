'use strict';
const button=document.getElementById('prepare'), status=document.getElementById('status');
button.addEventListener('click',async event=>{
  if (!event.isTrusted || button.disabled) return;
  button.disabled=true;
  status.textContent='正在生成本机只读预览…';
  try {
    const reply=await chrome.runtime.sendMessage({channel:'kepler-annotate-v1',
      op:'review-model-preview-read',token:location.hash.slice(1)});
    if (reply?.ok!==true) throw Error(reply?.error||'预览不可用，请重新打开');
    const value=reply.value;
    if (value?.networkEnabled!==false) throw Error('预览回执无效');
    if (value.status==='disabled') {status.textContent='尚未配置本地模型。未调用模型。';return;}
    if (value.status!=='configured_unverified'||typeof value.body!=='string') throw Error('预览回执无效');
    document.getElementById('config').textContent=JSON.stringify({endpoint:value.endpoint,model:value.model,
      timeoutMs:value.timeoutMs,maxOutputTokens:value.maxOutputTokens},null,2);
    document.getElementById('body').textContent=value.body;
    document.getElementById('result').hidden=false;
    status.textContent='仅供核对；未发送模型请求、未授权、未保存批准。来源或配置可能变化，重新打开可重新预览。';
  } catch(error) {status.textContent=error.message+'。未调用模型。';}
});
