'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const {chromium,browserExecutablePath,temporaryDirectory,TEST_THREAD_UUID}=require('./helpers.cjs');
const dir=path.resolve(__dirname,'..'),output=temporaryDirectory('project-ui-evidence');
const report={checks:[],output},record=()=>fs.writeFileSync(path.join(output,'report.json'),JSON.stringify(report,null,2));
const server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html;charset=utf-8');res.end('<!doctype html><html lang="zh"><title>项目增量验收</title><h1>旧文案</h1><p>本地批次查询</p></html>');});
let context,worker,cdp,id;
async function check(name,fn){try{const evidence=await fn();report.checks.push({name,status:'pass',evidence});console.log('PASS',name);}catch(e){report.checks.push({name,status:'fail',error:e.stack});throw e;}finally{record();}}
async function closedUI(page){
 const session=await context.newCDPSession(page);
 async function node(selector){const {root}=await session.send('DOM.getDocument',{depth:-1,pierce:true});function find(n){if(n.nodeName==='DIALOG'&&n.attributes?.some((v,i)=>i%2===0&&v==='class'&&n.attributes[i+1].split(' ').includes('ka-project')))return n;for(const child of [...(n.children||[]),...(n.shadowRoots||[])]){const found=find(child);if(found)return found;}}const dialog=find(root);assert(dialog,'项目弹窗存在');return selector?(await session.send('DOM.querySelector',{nodeId:dialog.nodeId,selector})).nodeId:dialog.nodeId;}
 function view(selector='',hasText){const evaluate=async(fn,arg)=>{const {object}=await session.send('DOM.resolveNode',{nodeId:await node(selector)});try{const r=await session.send('Runtime.callFunctionOn',{objectId:object.objectId,functionDeclaration:'function(arg){return ('+fn.toString()+')(this,arg);}',arguments:[{value:arg}],returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;}finally{await session.send('Runtime.releaseObject',{objectId:object.objectId});}};const click=async()=>{const r=await evaluate(el=>{const r=el.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};});await page.mouse.click(r.x,r.y);};return{evaluate,click,locator:s=>view(selector?selector+' '+s:s),textContent:()=>evaluate(el=>el.textContent),fill:async t=>{await click();await page.keyboard.press('ControlOrMeta+A');await page.keyboard.insertText(t);},wait:async text=>{await assertEventually(async()=>String(await evaluate(el=>el.textContent)).includes(text));}};}
 return view();
}
async function assertEventually(predicate){for(let n=0;n<100;n++){if(await predicate())return;await new Promise(r=>setTimeout(r,50));}assert.fail('等待界面状态超时');}
async function save(page,text){const ui=page.locator('#kp-annotate-host');await ui.locator('[data-mode=point]').click();await page.locator('h1').click();await ui.locator('[name=text]').fill(text);await ui.locator('[data-action=save]').click();await ui.locator('.ka-editor').waitFor({state:'hidden'});}
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'kepler-project-ui-'));
 const chrome=browserExecutablePath();
 context=await chromium.launchPersistentContext(profile,{executablePath:chrome,headless:true,args:['--enable-unsafe-extension-debugging','--disable-extensions-except='+dir,'--load-extension='+dir],viewport:{width:1440,height:1000}});
 worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');id=worker.url().split('/')[2];cdp=await context.browser().newBrowserCDPSession();
 await worker.evaluate(testThread=>{globalThis.projectBinding=null;globalThis.projectPayloads=[];globalThis.projectResults=[];globalThis.projectFail=false;globalThis.nativeDifferentRevision=false;chrome.runtime.sendNativeMessage=async(host,m)=>{if(globalThis.projectFail)throw Error('Native host has exited.');if(m.op==='project-info')return{ok:true,binding:globalThis.projectBinding};if(m.op==='project-bind'){globalThis.projectBinding={projectId:m.projectId,projectName:m.projectName,projectRoot:m.projectRoot};return{ok:true,binding:globalThis.projectBinding};}if(m.op==='project-sync'){if(!globalThis.projectBinding)return{ok:true,bound:false};globalThis.projectPayloads.push(m);return{ok:true,bound:true,projectRoot:globalThis.projectBinding.projectRoot,batchId:m.batch.batchId,revision:'c'.repeat(64),items:m.batch.annotations.map(a=>({id:a.id,revision:(a.text==='请将标题改为新文案'?'a':'b').repeat(64),result:globalThis.projectResults.find(r=>r.id===a.id&&r.revision===(a.text==='请将标题改为新文案'?'a':'b').repeat(64))||null}))};}if(m.op==='project-read'){const m=globalThis.projectPayloads.at(-1);return{ok:true,binding:globalThis.projectBinding,bound:!!globalThis.projectBinding,projectId:globalThis.projectBinding?.projectId,projectRoot:globalThis.projectBinding?.projectRoot,batchId:m?.batch.batchId,revision:(globalThis.nativeDifferentRevision?'d':'c').repeat(64),items:(m?.batch.annotations||[]).map(a=>({id:a.id,revision:(a.text==='请将标题改为新文案'?'a':'b').repeat(64),result:globalThis.projectResults.find(r=>r.id===a.id&&r.revision===(a.text==='请将标题改为新文案'?'a':'b').repeat(64))||null}))};}return{ok:true,defaultThread:testThread};};},TEST_THREAD_UUID);
 const page=await context.newPage();await page.goto('http://127.0.0.1:'+server.address().port+'/');const target=(await cdp.send('Target.getTargets',{filter:[{type:'tab',exclude:false}]})).targetInfos.find(t=>t.url===page.url());await cdp.send('Extensions.triggerAction',{id,targetId:target.targetId});
 const ui=page.locator('#kp-annotate-host');
 await check('项目本地入口保留原项目批次管理',async()=>{await ui.locator('[data-action=project]').waitFor({timeout:2000});await ui.locator('[data-action=list]').first().click();assert.equal(await ui.locator('[name=project]').count(),1);assert.equal(await ui.locator('[name=batch]').count(),1);});
 const dialog=await closedUI(page);
 await check('绑定界面隔离，合成事件不能设置项目路径',async()=>{await ui.locator('[data-action=project]').click();await dialog.wait('绑定');assert.equal(await page.evaluate(()=>!!document.querySelector('#kp-annotate-host').shadowRoot.querySelector('.ka-project')),false);await dialog.locator('input').evaluate(el=>{el.value='/tmp/evil';el.dispatchEvent(new Event('input',{bubbles:true,composed:true}));});await dialog.locator('[data-project=bind]').evaluate(el=>el.click());assert.equal(await worker.evaluate(()=>projectBinding),null);await dialog.locator('[data-project=bind]').click();assert.equal(await worker.evaluate(()=>projectBinding),null);});
 await check('真实绑定同步项目，保存新批注自动同步原话和图片',async()=>{await dialog.locator('input').fill('/tmp/kepler-ui-fixture');await dialog.locator('[data-project=bind]').click();await dialog.wait('已同步');await dialog.locator('[data-project=close]').click();await save(page,'请将标题改为新文案');await assertEventually(()=>worker.evaluate(()=>projectPayloads.some(p=>p.batch.annotations.some(a=>a.text==='请将标题改为新文案'))));const payload=await worker.evaluate(()=>projectPayloads.findLast(p=>p.batch.annotations.length));assert.equal(payload.aiTasks.tasks[0].rawComment,'请将标题改为新文案');assert.match(payload.assets[payload.batch.annotations[0].shot],/^data:image\/png;base64,/);});


 await check('本地建议只读预览不覆盖用户草稿、原话和审计记录',async()=>{
  await ui.locator('[data-edit="1"]').click();
  await ui.locator('.ka-review-draft').waitFor({state:'visible'});
  await ui.locator('.ka-review-state').filter({hasText:'尚未作出决定'}).waitFor();
  await ui.locator('[data-action=review-local-preview]').evaluate(el=>el.click());
  assert.equal(await ui.locator('[name=review-proposal]').inputValue(),'','脚本合成点击无效');
  await ui.locator('[data-action=review-local-preview]').click();
  await assertEventually(async()=>(await ui.locator('[name=review-proposal]').inputValue()).includes('请将标题改为新文案'));
  assert.match(await ui.locator('[name=review-proposal]').inputValue(),/不能推断修改目标/);
  await ui.locator('[name=review-proposal]').fill('用户自己编辑的建议');
  await ui.locator('[data-action=review-local-preview]').click();
  assert.equal(await ui.locator('[name=review-proposal]').inputValue(),'用户自己编辑的建议');
  const saved=await worker.evaluate(async()=>({
    batch:JSON.parse(await snapshot()),
    events:(await chrome.storage.local.get('kp-annotate-review-decisions-v1'))['kp-annotate-review-decisions-v1']
  }));
  assert.equal(saved.batch.annotations[0].text,'请将标题改为新文案');
  assert.equal(saved.events,undefined,'只读候选不产生批准事件');
  assert.equal(saved.batch.approvedSnapshot,undefined);
  await ui.locator('[data-action=cancel]').click();
 });


 await check('本地建议整理可显式取消或编辑时取消，迟到 Provider 结果不覆盖草稿',async()=>{
   await ui.locator('[data-edit="1"]').click();
   await ui.locator('.ka-review-state').filter({hasText:'尚未作出决定'}).waitFor();
   await worker.evaluate(()=>{
     globalThis.__reviewOriginalProvider = globalThis.KPReviewProvider;
     globalThis.__reviewPreviewHold = {started:false,aborted:false,finish:null};
     const adapter = __reviewOriginalProvider.createAdapter('local-template', (_, {signal}) => new Promise(resolve=>{
       __reviewPreviewHold.started = true;
       signal.addEventListener('abort',()=>{__reviewPreviewHold.aborted=true;},{once:true});
       __reviewPreviewHold.finish = () => resolve({
         schemaVersion:1,origin:'local-template',readOnly:true,
         proposal:'取消后不应出现的迟到建议',needsConfirmation:false
       });
     }));
     globalThis.KPReviewProvider = {...__reviewOriginalProvider,requestLocal:adapter.request};
   });
   try {
     await ui.locator('[data-action=review-local-preview]').click();
     await assertEventually(()=>worker.evaluate(()=>globalThis.__reviewPreviewHold.started));
     await ui.locator('[data-action=review-preview-cancel]').evaluate(button=>button.click());
     assert.equal(await worker.evaluate(()=>globalThis.__reviewPreviewHold.aborted),false,'合成点击不能取消');
     await ui.locator('[data-action=review-preview-cancel]').click();
     await assertEventually(()=>worker.evaluate(()=>globalThis.__reviewPreviewHold.aborted));
     await ui.locator('.ka-review-state').filter({hasText:'已停止整理'}).waitFor();
     await assertEventually(()=>worker.evaluate(()=>reviewPreviewRequests.size===0));
     await worker.evaluate(()=>globalThis.__reviewPreviewHold.finish());
     assert.equal(await ui.locator('[name=review-proposal]').inputValue(),'');
     // The user may edit while the provider is still thinking. Stop on the
     // first edit, even if the user subsequently clears or reverts that input.
     for (const [field,value,restore] of [
       ['text','用户正在修改原话','请将标题改为新文案'],
       ['review-proposal','用户正在手写建议','']
     ]) {
       await worker.evaluate(()=>Object.assign(__reviewPreviewHold,{started:false,aborted:false,finish:null}));
       await ui.locator('[data-action=review-local-preview]').click();
       await assertEventually(()=>worker.evaluate(()=>globalThis.__reviewPreviewHold.started));
       await ui.locator('[name='+field+']').fill(value);
       await ui.locator('.ka-review-state').filter({hasText:'编辑内容已变化，已停止整理'}).waitFor();
       await assertEventually(()=>worker.evaluate(()=>globalThis.__reviewPreviewHold.aborted));
       await assertEventually(()=>worker.evaluate(()=>reviewPreviewRequests.size===0));
       await ui.locator('[name='+field+']').fill(restore);
       await worker.evaluate(()=>globalThis.__reviewPreviewHold.finish());
       assert.equal(await ui.locator('[name=review-proposal]').inputValue(),'');
     }
     // A changed field with no trusted input event must still fail the
     // final source check before the asynchronous result is inserted.
     await worker.evaluate(()=>Object.assign(__reviewPreviewHold,{started:false,aborted:false,finish:null}));
     await ui.locator('[data-action=review-local-preview]').click();
     await assertEventually(()=>worker.evaluate(()=>globalThis.__reviewPreviewHold.started));
     await ui.locator('[name=text]').evaluate(el=>{el.value='未保存的新原话';});
     await worker.evaluate(()=>globalThis.__reviewPreviewHold.finish());
     await ui.locator('.ka-review-state').filter({hasText:'未填入旧建议'}).waitFor();
     assert.equal(await ui.locator('[name=review-proposal]').inputValue(),'');
     await ui.locator('[name=text]').fill('请将标题改为新文案');
     assert.equal(await worker.evaluate(async()=>
       (await chrome.storage.local.get('kp-annotate-review-decisions-v1'))['kp-annotate-review-decisions-v1']),undefined,
       '取消整理不能留下批准事件');
   } finally {
     await worker.evaluate(()=>{
       globalThis.__reviewPreviewHold?.finish?.();
       globalThis.KPReviewProvider=globalThis.__reviewOriginalProvider;
       delete globalThis.__reviewPreviewHold;delete globalThis.__reviewOriginalProvider;
     });
     if(await ui.locator('.ka-editor').isVisible())await ui.locator('[data-action=cancel]').click();
   }
 });

 await check('原编辑器显式检查模型配置，不发送批注、不暴露主机配置或写入决定',async()=>{
   await ui.locator('[data-edit="1"]').click();
   await ui.locator('.ka-review-state').filter({hasText:'尚未作出决定'}).waitFor();
   await ui.locator('[name=review-proposal]').fill('人工建议保持原样');
   await worker.evaluate(()=>{
     globalThis.__modelOriginalSend=chrome.runtime.sendNativeMessage;
     globalThis.__modelChecks=[];
     globalThis.__modelStatus='disabled';
     chrome.runtime.sendNativeMessage=async(host,m)=>{
       if(m.op!=='review-model-info')return __modelOriginalSend(host,m);
       __modelChecks.push(m);
       if(__modelStatus==='invalid')return {ok:true,status:'configured_unverified',networkEnabled:true};
       if(__modelStatus==='disabled')return {ok:true,status:'disabled',networkEnabled:false};
       return {ok:true,status:'configured_unverified',networkEnabled:false,requiresConsent:true,dataScope:'text-only',model:'fixture-model-name'};
     };
   });
   try{
     const button=ui.locator('[data-action=review-model-check]');
     await button.evaluate(el=>el.click());
     assert.deepEqual(await worker.evaluate(()=>__modelChecks),[]);
     await button.click();
     await ui.locator('.ka-review-state').filter({hasText:'尚未配置本地模型'}).waitFor();
     await worker.evaluate(()=>{__modelStatus='configured';});
     await button.click();
     await ui.locator('.ka-review-state').filter({hasText:'可达性未验证'}).waitFor();
     assert(!((await ui.locator('.ka-review-state').textContent()).includes('fixture-model-name')));
     assert.equal(await ui.locator('[name=review-proposal]').inputValue(),'人工建议保持原样');
     await worker.evaluate(()=>{__modelStatus='invalid';});
     await button.click();
     await ui.locator('.ka-review-state').filter({hasText:'模型能力声明无效'}).waitFor();
     assert.deepEqual(await worker.evaluate(()=>__modelChecks),Array(3).fill({op:'review-model-info'}));
     assert.equal(await worker.evaluate(async()=>(await chrome.storage.local.get('kp-annotate-review-decisions-v1'))['kp-annotate-review-decisions-v1']),undefined);
   }finally{
     await worker.evaluate(()=>{chrome.runtime.sendNativeMessage=__modelOriginalSend;delete globalThis.__modelOriginalSend;delete globalThis.__modelChecks;delete globalThis.__modelStatus;});
     await ui.locator('[data-action=cancel]').click();
   }
 });


 await check('独立扩展页仅预览四字段请求，网页不能读取或触发预检',async()=>{
   await ui.locator('[data-edit="1"]').click();
   await ui.locator('.ka-review-state').filter({hasText:'尚未作出决定'}).waitFor();
   await ui.locator('[name=review-proposal]').fill('人工建议保持原样');
   await worker.evaluate(()=>{
     globalThis.__previewOriginalSend=chrome.runtime.sendNativeMessage;
     globalThis.__previewCalls=[];
     globalThis.__previewSends=[];
     globalThis.__previewAllowSend=false;
     chrome.runtime.sendNativeMessage=async(host,m)=>{
       if(m.op==='review-model-send'){
         __previewSends.push(m);
         return {ok:true,proposal:'合成模型建议',needsConfirmation:true,sourceHash:m.sourceHash,requestDigest:m.requestDigest};
       }
       if(m.op!=='review-model-prepare')return __previewOriginalSend(host,m);
       __previewCalls.push(m);
       const endpoint='http://127.0.0.1:8080/v1/chat/completions',model='fixture-model',timeoutMs=5000;
       const body=JSON.stringify({model,stream:false,max_tokens:512,messages:[
         {role:'system',content:'synthetic fixture'},{role:'user',content:JSON.stringify(m.annotation)}]});
       return {ok:true,status:'configured_unverified',networkEnabled:false,requiresConsent:true,dataScope:'text-only',
         kind:'openai-compatible-local',endpoint,model,timeoutMs,maxOutputTokens:512,body,sourceHash:m.sourceHash,
         sendEnabled:__previewAllowSend,
         requestDigest:await sha256Text(JSON.stringify({body,endpoint,sourceHash:m.sourceHash,timeoutMs}))};
     };
   });
   let preview;
   try {
     const button=ui.locator('[data-action=review-model-preview-open]');
     const before=context.pages().length;
     await button.evaluate(el=>el.click());
     assert.equal(context.pages().length,before);
     [preview]=await Promise.all([context.waitForEvent('page'),button.click()]);
     await preview.waitForURL('chrome-extension://'+id+'/review-model-preview.html#*');
     await preview.locator('#prepare').waitFor();
     assert.deepEqual(await worker.evaluate(()=>__previewCalls),[]);
     const token=new URL(preview.url()).hash.slice(1);
     const denied=await worker.evaluate(async token=>{
       try {await handle({op:'review-model-preview-read',token},{id:chrome.runtime.id,tab:{id:1},frameId:0,url:'https://example.invalid/'});return false;}
       catch (_) {return true;}
     },token);
     assert.equal(denied,true);
     await preview.locator('#prepare').evaluate(el=>el.click());
     assert.deepEqual(await worker.evaluate(()=>__previewCalls),[]);
     await preview.locator('#prepare').click();
     await preview.locator('#result').waitFor({state:'visible'});
     assert.match(await preview.locator('#config').textContent(),/fixture-model/);
     assert.match(await preview.locator('#body').textContent(),/请将标题改为新文案/);
     await preview.locator('#evidence').waitFor({state:'visible'});
     const expectedShot=await worker.evaluate(()=>{const p=projectPayloads.findLast(p=>p.batch.annotations.length);return p.assets[p.batch.annotations[0].shot];});
     const localShot=preview.locator('#evidence-images img');
     assert.equal(await localShot.count(),1);
     assert.equal(await localShot.getAttribute('src'),expectedShot);
     await assertEventually(()=>localShot.evaluate(img=>img.complete&&img.naturalWidth>0));
     assert.match(await preview.locator('#evidence-status').textContent(),/不随文字请求发送/);
     assert.equal((await preview.locator('#body').textContent()).includes('data:image/'),false);
     const calls=await worker.evaluate(()=>__previewCalls);
     assert.equal(calls.length,1);
     assert.deepEqual(Object.keys(calls[0].annotation).sort(),['expected','observed','reproduction','text']);
     assert.deepEqual(Object.keys(calls[0]).sort(),['annotation','op','sourceHash']);
     assert.equal(await ui.locator('[name=review-proposal]').inputValue(),'人工建议保持原样');
     assert.equal(await worker.evaluate(async()=>(await chrome.storage.local.get('kp-annotate-review-decisions-v1'))['kp-annotate-review-decisions-v1']),undefined);
     await preview.reload();
     await preview.locator('#prepare').click();
     await preview.locator('#status').filter({hasText:'凭据无效或已过期'}).waitFor();
     assert.equal(await worker.evaluate(()=>__previewCalls.length),1);
     assert.deepEqual(await worker.evaluate(()=>__previewSends),[]);
     await preview.close();
     await page.bringToFront();
     await worker.evaluate(()=>{globalThis.__previewAllowSend=true;});
     [preview]=await Promise.all([context.waitForEvent('page'),button.click()]);
     await preview.locator('#prepare').click();
     await preview.locator('#send').waitFor({state:'visible'});
     const imageChoice=preview.locator('.vision-choice');
     assert.equal(await imageChoice.count(),1);
     assert.equal(await imageChoice.isChecked(),false);
     assert.equal(await preview.locator('#vision-draft').isDisabled(),true);
     await imageChoice.check();
     assert.equal(await preview.locator('#send').isDisabled(),true);
     await preview.locator('#vision-draft').evaluate(el=>el.click());
     assert.equal(await preview.locator('#vision-draft-result').isVisible(),false);
     await preview.locator('#vision-draft').click();
     await preview.locator('#vision-draft-result').waitFor({state:'visible'});
     const visionDraft=JSON.parse(await preview.locator('#vision-draft-result').textContent());
     assert.equal(visionDraft.images.length,1);
     assert.match(visionDraft.images[0].sha256,/^[a-f0-9]{64}$/);
     assert.equal(visionDraft.networkEnabled,false);
     assert.match(visionDraft.draftDigest,/^[a-f0-9]{64}$/);
     assert.match(visionDraft.visionRequestDigest,/^[a-f0-9]{64}$/);
     assert.equal(await preview.locator('#vision-wire-body').textContent(),'');
     await preview.locator('#vision-wire summary').click();
     await assertEventually(async()=>Boolean(await preview.locator('#vision-wire-body').textContent()));
     const wire=await preview.locator('#vision-wire-body').textContent();
     const visionBody=JSON.parse(wire);
     const original=JSON.parse(await preview.locator('#body').textContent());
     assert.equal(visionBody.model,original.model);
     assert.equal(visionBody.max_tokens,original.max_tokens);
     assert.deepEqual(visionBody.messages[1].content,[{type:'text',text:original.messages[1].content},
       {type:'image_url',image_url:{url:await preview.locator('#evidence-images img').getAttribute('src')}}]);
     const crypto=require('node:crypto');
     assert.equal(visionDraft.visionRequestDigest,crypto.createHash('sha256').update(JSON.stringify({
       body:wire,draftDigest:visionDraft.draftDigest,endpoint:visionDraft.endpoint,
       sourceHash:(await worker.evaluate(()=>__previewCalls.at(-1))).sourceHash,timeoutMs:visionDraft.timeoutMs
     })).digest('hex'));
     assert.deepEqual(await worker.evaluate(()=>__previewSends),[]);
     assert.equal(await worker.evaluate(()=>__previewCalls.length),2);
     await imageChoice.uncheck();
     assert.equal(await preview.locator('#vision-draft-result').isVisible(),false);
     assert.equal(await preview.locator('#vision-wire').isVisible(),false);
     assert.equal(await preview.locator('#vision-wire-body').textContent(),'');
     assert.equal(await preview.locator('#send').isDisabled(),false);
     await preview.locator('#send').evaluate(el=>el.click());
     assert.deepEqual(await worker.evaluate(()=>__previewSends),[],'合成点击不得发送');
     await preview.locator('#send').click();
     await preview.locator('#send-result').waitFor({state:'visible'});
     assert.equal(await preview.locator('#proposal').textContent(),'合成模型建议');
     assert.equal(await preview.locator('#send').isDisabled(),true);
     const sends=await worker.evaluate(()=>__previewSends);
     assert.equal(sends.length,1);
     assert.deepEqual(Object.keys(sends[0]).sort(),['annotation','op','requestDigest','sourceHash']);
     assert.equal(await ui.locator('[name=review-proposal]').inputValue(),'人工建议保持原样');
     assert.equal(await worker.evaluate(async()=>(await chrome.storage.local.get('kp-annotate-review-decisions-v1'))['kp-annotate-review-decisions-v1']),undefined);
     await page.bringToFront();
     const receive=ui.locator('[data-action=review-model-preview-receive]');
     await receive.click();
     await ui.locator('.ka-review-state').filter({hasText:'已有建议草稿'}).waitFor();
     assert.equal(await ui.locator('[name=review-proposal]').inputValue(),'人工建议保持原样');
     await ui.locator('[name=review-proposal]').fill('');
     await receive.evaluate(el=>el.click());
     assert.equal(await ui.locator('[name=review-proposal]').inputValue(),'');
     await receive.click();
     await ui.locator('.ka-review-state').filter({hasText:'已领取模型建议'}).waitFor();
     assert.equal(await ui.locator('[name=review-proposal]').inputValue(),'合成模型建议');
     assert.equal(await ui.locator('[name=text]').inputValue(),'请将标题改为新文案');
     assert.equal(await worker.evaluate(()=>__previewSends.length),1);
     assert.equal(await worker.evaluate(async()=>(await chrome.storage.local.get('kp-annotate-review-decisions-v1'))['kp-annotate-review-decisions-v1']),undefined);
     await ui.locator('[name=review-proposal]').fill('');
     await receive.click();
     await ui.locator('.ka-review-state').filter({hasText:'没有当前批注可领取'}).waitFor();
     assert.equal(await ui.locator('[name=review-proposal]').inputValue(),'');
   } finally {
     if(preview)await preview.close();
     await worker.evaluate(()=>{chrome.runtime.sendNativeMessage=__previewOriginalSend;delete globalThis.__previewOriginalSend;delete globalThis.__previewCalls;delete globalThis.__previewSends;delete globalThis.__previewAllowSend;});
     await page.bringToFront();
     await ui.locator('[data-action=cancel]').click();
   }
 });

 await check('人工决定在原编辑器生成本地历史，拒绝脚本点击且不改 v1 原话',async()=>{
  await ui.locator('[data-edit="1"]').click();
  await ui.locator('.ka-review-draft').waitFor({state:'visible'});
  await ui.locator('.ka-review-state').filter({hasText:'尚未作出决定'}).waitFor();
  await ui.locator('[name=review-proposal]').fill('建议把标题改为更简洁的表达');
  await ui.locator('[data-action=review-adopt]').evaluate(button=>button.click());
  const empty=await worker.evaluate(async()=>((await chrome.storage.local.get('kp-annotate-review-decisions-v1'))['kp-annotate-review-decisions-v1']));
  assert.equal(empty,undefined,'脚本合成点击不产生事件');
  await ui.locator('[data-action=review-reject]').click();
  await ui.locator('.ka-review-state').filter({hasText:'已拒绝草稿'}).waitFor();
  await ui.locator('[name=review-proposal]').fill('调整标题前先复核预期');
  await ui.locator('[data-action=review-reconfirm]').click();
  await ui.locator('.ka-review-state').filter({hasText:'已重新确认'}).waitFor();
  await ui.locator('[data-action=review-withdraw]').click();
  await ui.locator('.ka-review-state').filter({hasText:'已撤回采纳'}).waitFor();
  await ui.locator('.ka-review-state').filter({hasText:'当前 Native 条目版本复核一致'}).waitFor();
  const audit=await worker.evaluate(async()=>((await chrome.storage.local.get('kp-annotate-review-decisions-v1'))['kp-annotate-review-decisions-v1']));
  const records=Object.values(audit.records)[0];
  assert.equal(records.length,3);
  assert.deepEqual(records.map(e=>e.action),['reject','reconfirm','withdraw']);
  assert.equal(records[1].previousId,records[0].id);
  assert.equal(records[2].previousId,records[1].id);
  assert.equal(records[2].sourceSnapshotHash,records[0].sourceSnapshotHash);
  assert.match(records[2].sourceHash,/^[a-f0-9]{64}$/,'规范化 H1 来源摘要已绑定');
  assert.equal(records[2].nativeItemRevision,'a'.repeat(64),'本地决定记录了真实同步后的精确 Native 条目版本');
  assert.equal(records[2].nativeBatchRevision,'c'.repeat(64),'本地决定记录了所核对的 Native 批次版本');
  assert.match(records[2].evidenceHashes['shots/001.png'],/^[a-f0-9]{64}$/,'截图实际字节已计算 SHA-256');
  const tamper=await worker.evaluate(async()=>{
    const raw=await snapshot(), batch=JSON.parse(raw), item=batch.annotations[0];
    const assetKey=physicalPath(batch.batchId,item.shot);
    const original=(await assets('readonly',[[assetKey]]))[assetKey];
    const replacement='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l24AAAAASUVORK5CYII=';
    try {
      const normal=await reviewDecision({expected:raw,itemId:item.id},false);
      await assets('readwrite',[[assetKey,replacement]]);
      const changed=await reviewDecision({expected:raw,itemId:item.id},false);
      let rejected=null;
      try {
        await reviewDecision({expected:raw,itemId:item.id,action:'reconfirm',proposal:'来自旧图片的决定必须拒绝',previousId:normal.event.id,expectedSourceHash:normal.sourceHash},true);
      } catch(error) { rejected=error.code; }
      const state=(await chrome.storage.local.get(REVIEW_DECISIONS))[REVIEW_DECISIONS];
      return {normal:normal.stale,changed:changed.stale,normalHash:normal.event.sourceHash,rejected,
        unchanged:state.records[JSON.stringify([batch.projectId,batch.batchId,item.id])].length===3};
    } finally {
      await assets('readwrite',[[assetKey,original]]);
    }
  });
  const bindingCheck=await worker.evaluate(async()=>{
    const raw=await snapshot(), batch=JSON.parse(raw);
    const linked=await reviewNativeLink(batch,raw,1);
    const current=await reviewDecision({expected:raw,itemId:1},false);
    globalThis.nativeDifferentRevision=true;
    const mismatched=await reviewNativeLink(batch,raw,1);
    const changed=await reviewDecision({expected:raw,itemId:1},false);
    globalThis.nativeDifferentRevision=false;
    globalThis.projectFail=true;
    const offline=await reviewNativeLink(batch,raw,1);
    const unavailable=await reviewDecision({expected:raw,itemId:1},false);
    globalThis.projectFail=false;
    return {linked,mismatched,offline,witnesses:[current.nativeWitness,changed.nativeWitness,unavailable.nativeWitness]};
  });
  assert.equal(bindingCheck.linked?.itemRevision,'a'.repeat(64));
  assert.equal(bindingCheck.mismatched,null,'Native HEAD 变化后不能复用上次同步的版本回执');
  assert.equal(bindingCheck.offline,null,'Native 断连不得伪造条目版本');
  assert.deepEqual(bindingCheck.witnesses,['current','unverified','unverified'],
    '读回决定时须重新核对 Native；HEAD 变化和离线均不得标记当前已验证');
  assert.equal(tamper.normal,false,'原图片与来源摘要一致');
  assert.equal(tamper.changed,true,'图片内容变化但批注 JSON 不变时旧决定必须失效');
  assert.equal(tamper.rejected,'KP_REVIEW_SOURCE_CONFLICT','界面读取后图片被替换，旧来源令牌不得写入新决定');
  assert.equal(tamper.unchanged,true,'冲突不能添加任何审计事件');
  assert.equal(tamper.normalHash,records[2].sourceHash);
  const saved=await worker.evaluate(async()=>JSON.parse(await snapshot()));
  assert.equal(saved.annotations[0].text,'请将标题改为新文案');
  assert.equal(saved.approvedSnapshot,undefined);
  assert.equal(saved.annotations[0].approvedReview,undefined);
  await worker.evaluate(()=>{nativeDifferentRevision=true;});
  await ui.locator('[data-action=cancel]').click();
  await ui.locator('[data-edit="1"]').click();
  await ui.locator('.ka-review-state').filter({hasText:'仅保留记录时版本；当前未复核'}).waitFor();
  await worker.evaluate(()=>{nativeDifferentRevision=false;});
  await ui.locator('[data-action=cancel]').click();
 });
 await check('非可信 DOM 点击和表单提交不能保存或修改原批注',async()=>{
  await ui.locator('[data-edit="1"]').click();
  await ui.locator('[name=text]').fill('合成页面脚本企图改写原话');
  await ui.locator('[data-action=save]').evaluate(button=>button.click());
  assert.equal(await ui.locator('.ka-editor').isVisible(),true,'脚本点击不能关闭编辑器');
  await ui.locator('.ka-editor form').evaluate(form=>form.requestSubmit());
  assert.equal(await ui.locator('.ka-editor').isVisible(),true,'隐式表单提交不能保存');
  const persisted=await worker.evaluate(async()=>JSON.parse(await snapshot()));
  assert.equal(persisted.annotations.find(a=>a.id===1)?.text,'请将标题改为新文案');
  await ui.locator('[data-action=cancel]').click();
 });
 await check('本地类别候选不覆盖原话，只有真实用户点击才采纳',async()=>{
  assert.equal(await ui.locator('[data-edit="1"]').count(),1,'真实保存后才进行编辑器候选验收');
  await ui.locator('[data-edit="1"]').click();
  await ui.locator('[name=text]').fill('这里有错别字');
  await ui.locator('.ka-category-suggestion').waitFor({state:'visible'});
  assert.equal(await ui.locator('[name=category]').inputValue(),'视觉');
  await ui.locator('[data-action=adopt-category]').evaluate(button=>button.click());
  assert.equal(await ui.locator('[name=category]').inputValue(),'视觉');
  await ui.locator('[data-action=dismiss-category]').click();
  assert.equal(await ui.locator('.ka-category-suggestion').isVisible(),false);
  await ui.locator('[name=text]').fill('文字错误需要调整');
  await ui.locator('.ka-category-suggestion').waitFor({state:'visible'});
  await ui.locator('[data-action=adopt-category]').click();
  assert.equal(await ui.locator('[name=category]').inputValue(),'文案');
  assert.equal(await ui.locator('[name=text]').inputValue(),'文字错误需要调整');
  await ui.locator('[data-action=cancel]').click();
 });
 await check('AI回写显示待验收、说明及提交，不自动替用户完成',async()=>{await worker.evaluate(()=>{projectResults=[{id:1,revision:'a'.repeat(64),status:'待验收',summary:'标题已改，等待验收',branch:'codex/annotation-fixture',commit:'a'.repeat(40),checks:[{command:'node check.cjs',exitCode:0}]}];});await ui.locator('[data-action=project-read]').click();await ui.locator('.ka-ai-result').filter({hasText:'待验收'}).waitFor();assert((await ui.locator('.ka-ai-result').textContent()).includes('标题已改'));assert((await ui.locator('article a').first().textContent()).includes('未处理'));await page.screenshot({path:path.join(output,'ai-result-visible.png')});});
 await check('修改原话后旧AI结果立即失效；查询故障保留浏览器批注',async()=>{await ui.locator('[data-edit="1"]').click();await ui.locator('[name=text]').fill('请改成另一标题');await ui.locator('[data-action=save]').click();await ui.locator('.ka-editor').waitFor({state:'hidden'});assert.equal(await ui.locator('.ka-ai-result').count(),0);await worker.evaluate(()=>{projectFail=true;});await ui.locator('[data-action=project-read]').click();await ui.locator('.ka-project-summary').filter({hasText:'保留'}).waitFor();assert.equal(await worker.evaluate(async()=>JSON.parse(await snapshot()).annotations.length),1);await worker.evaluate(()=>{projectFail=false;});
  await ui.locator('[data-edit="1"]').click();
  await ui.locator('.ka-review-state').filter({hasText:'旧决定已过期'}).waitFor();
  assert.equal(await ui.locator('[data-action=review-reconfirm]').isVisible(),true);
  await ui.locator('[data-action=cancel]').click();
 });
 await page.screenshot({path:path.join(output,'project-results.png')});report.status='passed';record();console.log(JSON.stringify({output,checks:report.checks.length,status:report.status}));
})().catch(e=>{report.status='failed';record();console.error(e);process.exitCode=1;}).finally(async()=>{if(context)await context.close();server.close();});
