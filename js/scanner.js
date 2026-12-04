import { DEFAULT_CENTERS } from './state.js';
import { convertNotation } from './notation.js';
import { rgbToLab, deltaE, centerMatches, paletteSeparated, sampleGrid, classifyFaces } from './scanner-colors.js';

export function createCamera({ video, onFrame, onStatus, isActive,
  mediaDevices = globalThis.navigator?.mediaDevices, secure = globalThis.isSecureContext }) {
  let generation=0, stream=null, timer=null, requestTimer=null;
  video.addEventListener?.('error',()=>{if(stream)stop('scanFailed');});
  const release = media => media?.getTracks().forEach(track=>track.stop());
  function stop(status='scanCameraOff') {
    generation++;
    clearTimeout(timer); clearTimeout(requestTimer);
    release(stream); stream=null;
    video.pause(); video.srcObject=null;
    onStatus(status);
  }
  async function start() {
    stop();
    if (!isActive()) return;
    if (!secure) { onStatus('scanSecure'); return; }
    if (!mediaDevices?.getUserMedia) { onStatus('scanUnsupported'); return; }
    const request=++generation;
    onStatus('scanCameraStarting');
    requestTimer=setTimeout(()=>{ if (request===generation) stop('scanCameraTimeout'); },30000);
    try {
      const received=await mediaDevices.getUserMedia({video:{facingMode:'environment'},audio:false});
      if (request!==generation) { release(received); return; }
      if (!isActive()) { release(received); stop(); return; }
      stream=received;
      for (const track of stream.getTracks()) track.addEventListener('ended',()=>{
        if (request===generation) stop('scanCameraEnded');
      });
      video.srcObject=stream;
      await video.play();
      if (request!==generation) return;
      if (!isActive()) { stop(); return; }
      clearTimeout(requestTimer);
      onStatus('scanCameraLive');
      const tick=()=>{
        if (request!==generation) return;
        if (!isActive()) { stop(); return; }
        try { if (video.readyState>=2 && video.videoWidth && video.videoHeight) onFrame(video); }
        catch { stop('scanFailed'); return; }
        if (request===generation) timer=setTimeout(tick,100);
      };
      tick();
    } catch(error) {
      if (request!==generation) return;
      const code={NotAllowedError:'scanDenied',SecurityError:'scanDenied',NotFoundError:'scanMissing',
        OverconstrainedError:'scanMissing',NotReadableError:'scanBusy'}[error.name] ?? 'scanFailed';
      stop(code);
    }
  }
  return {start,stop};
}

const ORDER=['F','R','B','L','U','D'];
const TOP={F:'U',R:'U',B:'U',L:'U',U:'B',D:'F'};

export function createScanner({root,settings,t,onTransfer}) {
  const $=selector=>root.querySelector(selector);
  const video=$('#scan-video'), canvas=$('#scan-canvas');
  canvas.width=canvas.height=300;
  const context=canvas.getContext('2d',{willReadFrequently:true});
  let stage='centers', face=ORDER[0], palette={}, captures={};
  let latest=null, history=[], lastFrameTime=-1, sampledAt=0, issue='', cameraStatus='scanCameraOff';
  const cells=Array.from({length:9},()=>{
    const cell=document.createElement('span'); cell.className='scan-cell'; $('#scan-grid').append(cell); return cell;
  });
  const progress=ORDER.map(value=>{
    const item=document.createElement('li'); item.dataset.face=value; $('#scan-progress').append(item); return item;
  });
  for (const value of ORDER) {
    const option=document.createElement('option'); option.value=value; $('#scan-face').append(option);
  }
  const text=(selector,value)=>{const element=$(selector);if(element.textContent!==value)element.textContent=value;};
  const colorName=value=>t(`colors.${DEFAULT_CENTERS[value]}`);
  const faceName=value=>`${convertNotation(value,settings.notation)} · ${t(`faces.${value}`)}`;
  const ready=()=>latest && performance.now()-sampledAt<500 && cameraStatus==='scanCameraLive';
  const clearSample=()=>{latest=null;history=[];lastFrameTime=-1;issue='';};
  const camera=createCamera({video,isActive:()=>!root.hidden && !document.hidden,
    onStatus:status=>{cameraStatus=status;clearSample();render();},onFrame:readFrame});

  function readFrame() {
    // A frozen or not-yet-decoded video must never enable capture of an old frame.
    if (video.currentTime===lastFrameTime) { if (!ready()) {latest=null;render();} return; }
    lastFrameTime=video.currentTime;
    const side=Math.min(video.videoWidth,video.videoHeight);
    context.drawImage(video,(video.videoWidth-side)/2,(video.videoHeight-side)/2,side,side,0,0,300,300);
    const samples=sampleGrid(context.getImageData(0,0,300,300));
    const required=stage==='centers'?[samples[4]]:samples;
    if (required.some(sample=>sample.spread>35 || Math.max(...sample.rgb)<15)) {
      history=[];latest=null;render();return;
    }
    const rgb=samples.map(sample=>sample.rgb);
    const previous=history.at(-1);
    const indices=stage==='centers'?[4]:[0,1,2,3,4,5,6,7,8];
    if (previous && indices.some(i=>deltaE(rgbToLab(rgb[i]),rgbToLab(previous[i]))>6)) history=[];
    history.push(rgb); if (history.length>3) history.shift();
    latest=history.length===3 ? rgb.map((_,i)=>[0,1,2].map(c=>history.reduce((sum,row)=>sum+row[i][c],0)/3)) : null;
    sampledAt=performance.now();
    render();
  }

  function render() {
    const count=Object.keys(captures).length, calibrated=Object.keys(palette).length;
    const running=['scanCameraStarting','scanCameraLive'].includes(cameraStatus);
    text('#scan-status',t(cameraStatus));
    text('#scan-stage',t(stage==='centers'?'scanCalibrate':'scanFaces',{count:stage==='centers'?calibrated:count}));
    text('#scan-instruction',t(stage==='centers'?'scanCenterInstruction':'scanFaceInstruction',{
      face:faceName(face),color:colorName(face),top:colorName(TOP[face]),
    }));
    text('#scan-top',t('scanTop',{color:colorName(TOP[face])}));
    $('#scan-top').hidden=stage==='centers';
    $('#scan-grid').classList.toggle('calibrating',stage==='centers');
    $('#scan-start').disabled=running;
    $('#scan-stop').disabled=!running;
    $('#scan-face').value=face;
    for (const option of $('#scan-face').options) option.textContent=`${faceName(option.value)} — ${colorName(option.value)}`;
    progress.forEach((item,i)=>{
      const done=stage==='centers'?!!palette[DEFAULT_CENTERS[ORDER[i]]]:!!captures[ORDER[i]];
      item.textContent=t('scanProgressFace',{face:convertNotation(ORDER[i],settings.notation),status:t(done?'scanSaved':'scanWaiting')});
      item.classList.toggle('saved',done); item.classList.toggle('current',ORDER[i]===face);
    });
    let preview=null, wrongCenter=false;
    if (ready() && stage==='faces') {
      preview=classifyFaces({...captures,[face]:latest},palette);
      wrongCenter=!centerMatches(latest[4],DEFAULT_CENTERS[face],palette);
    }
    cells.forEach((cell,i)=>{
      const color=preview?.cube[face][i];
      cell.dataset.color=color ?? 'empty';
      cell.textContent=color ?? '';
      cell.classList.toggle('uncertain',preview?.uncertain.some(entry=>entry.face===face && entry.index===i) ?? false);
    });
    text('#scan-quality',t(issue || (wrongCenter?'scanWrongCenter':ready()?'scanReadyCapture':'scanAlign')));
    text('#scan-capture',t(stage==='centers'?'scanSaveCenter':captures[face]?'scanReplaceFace':'scanSaveFace'));
    $('#scan-capture').disabled=!ready() || wrongCenter;
    text('#scan-transfer',t('scanTransfer',{count}));
    $('#scan-transfer').disabled=count===0;
    const uncertain=count ? classifyFaces(captures,palette).uncertain : [];
    text('#scan-review',count ? t('scanReview',{count,uncertain:uncertain.length}) : '');
    text('#scan-uncertain',uncertain.length ? t('checkCells',{cells:uncertain.map(cell=>`${convertNotation(cell.face,settings.notation)}${cell.index+1}`).join(', ')}) : '');
  }

  function capture() {
    if (!ready()) return;
    if (stage==='centers') {
      const candidate={...palette,[DEFAULT_CENTERS[face]]:[...latest[4]]};
      if (!paletteSeparated(candidate)) {issue='scanCentersSimilar';render();return;}
      palette=candidate;
      const next=ORDER.find(value=>!palette[DEFAULT_CENTERS[value]]);
      if (next) face=next;
      else {stage='faces';face=ORDER[0];}
    } else {
      if (!centerMatches(latest[4],DEFAULT_CENTERS[face],palette)) return;
      captures[face]=latest.map(rgb=>[...rgb]);
      face=ORDER.find(value=>!captures[value]) ?? face;
    }
    clearSample();render();
  }
  $('#scan-start').addEventListener('click',()=>camera.start());
  $('#scan-stop').addEventListener('click',()=>camera.stop());
  $('#scan-face').addEventListener('change',event=>{face=event.target.value;clearSample();render();});
  $('#scan-capture').addEventListener('click',capture);
  $('#scan-restart').addEventListener('click',()=>{
    stage='centers';face=ORDER[0];palette={};captures={};clearSample();render();
  });
  $('#scan-transfer').addEventListener('click',()=>{
    if (!Object.keys(captures).length) return;
    const result=classifyFaces(captures,palette);
    camera.stop();onTransfer(result.cube,result.uncertain);
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)camera.stop();});
  window.addEventListener('pagehide',()=>camera.stop());
  return {render,stop:camera.stop};
}
