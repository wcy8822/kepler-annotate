'use strict';
const button=document.getElementById('prepare'), status=document.getElementById('status');
const send=document.getElementById('send');
let requestDigest=null;
// Data URLs originate in the verified local IndexedDB read; never fetch remote images.
function renderEvidencePreview(value) {
  const panel=document.getElementById('evidence'), label=document.getElementById('evidence-status');
  const images=document.getElementById('evidence-images');
  images.replaceChildren();
  panel.hidden=false;
  if (value?.status!=='ready'||!Array.isArray(value.images)||value.images.length>20||
      value.images.some(image=>typeof image?.path!=='string'||! /^(?:shots|refs)\//.test(image.path)||
        typeof image.sha256!=='string'||! /^[a-f0-9]{64}$/.test(image.sha256)||
        typeof image.dataURL!=='string'||image.dataURL.length>4*1024*1024||
        !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image.dataURL))||
      value.images.reduce((size,image)=>size+image.dataURL.length,0)>4*1024*1024) {
    label.textContent='图片无法在本页完整预览（可能超过本机预览限制），文字请求仍不包含图片。';return;
  }
  label.textContent=value.images.length?'以下为已保存的原始截图及参考图，仅在本扩展页展示，不随文字请求发送。':'当前批注没有已保存的图片。';
  for (const image of value.images) {
    const figure=document.createElement('figure'), picture=document.createElement('img'), caption=document.createElement('figcaption');
    picture.alt=image.path.startsWith('shots/')?'原始截图':'参考图';
    picture.referrerPolicy='no-referrer';
    picture.src=image.dataURL;
    caption.textContent=picture.alt+' · '+image.path;
    figure.append(picture,caption);images.append(figure);
  }
}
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
    renderEvidencePreview(value.evidencePreview);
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
