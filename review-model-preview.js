'use strict';
const button=document.getElementById('prepare'), status=document.getElementById('status');
const send=document.getElementById('send');
let requestDigest=null;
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
    if (value.sendEnabled===true && typeof value.requestDigest==='string' && /^[a-f0-9]{64}$/.test(value.requestDigest)) {
      requestDigest=value.requestDigest;
      document.getElementById('send-controls').hidden=false;
      send.disabled=false;
      status.textContent='请核对正文和目的地。尚未发送模型请求。';
    } else {
      status.textContent='仅供核对；本机未开放发送，未调用模型、未保存批准。';
    }
  } catch(error) {status.textContent=error.message+'。未调用模型。';}
});

send.addEventListener('click',async event=>{
  if (!event.isTrusted || send.disabled || !requestDigest) return;
  send.disabled=true;
  const digest=requestDigest;
  requestDigest=null;
  status.textContent='正在请求本机模型，不会自动重试…';
  try {
    const reply=await chrome.runtime.sendMessage({channel:'kepler-annotate-v1',
      op:'review-model-preview-send',token:location.hash.slice(1),requestDigest:digest});
    if (reply?.ok!==true) throw Error(reply?.error||'未取得有效建议');
    const value=reply.value;
    if (typeof value?.proposal!=='string'||typeof value.needsConfirmation!=='boolean')
      throw Error('模型建议回执无效');
    document.getElementById('proposal').textContent=value.proposal;
    document.getElementById('confirmation').textContent=value.needsConfirmation?'仍需确认预期或细节。':'仅供人工审阅。';
    document.getElementById('send-result').hidden=false;
    status.textContent='已收到只读建议。两分钟内回到原批注编辑器，主动点击「领取模型建议」（已有草稿须先自行清空）。网页可能读取编辑器文字；未修改批注、未采纳、未批准开发任务。';
  } catch(error) {
    status.textContent=error.message+'。请求可能已经发送，请先核对本机服务；不会自动重试。';
  }
});
