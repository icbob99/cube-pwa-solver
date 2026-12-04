import Cube from '../lib/cubejs/cube.js';
import { FACES, DEFAULT_CENTERS } from '../js/state.js';
const frame=document.querySelector('iframe'), output=document.querySelector('#results'), log=[];
const assert=(condition,message)=>{if(!condition)throw new Error(message);};
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(predicate,message,timeout=15000) {
  const started=performance.now();
  while(!predicate()) {if(performance.now()-started>timeout)throw new Error(message);await delay(50);}
}
const pass=message=>{log.push(`PASS ${message}`);output.textContent=log.join('\n');};
const streams=[];
let devices, originalGetUserMedia, source;
try {
  await until(()=>frame.contentDocument.querySelector('#solve')?.disabled===false,'App did not start');
  const win=frame.contentWindow, doc=frame.contentDocument, $=selector=>doc.querySelector(selector);
  const change=(selector,value)=>{$(selector).value=value;$(selector).dispatchEvent(new win.Event('change',{bubbles:true}));};
  const navigate=async hash=>{win.location.hash=hash;await until(()=>!$(hash).hidden,'Navigation failed');};
  source=document.createElement('canvas'); source.width=640;source.height=480;
  const context=source.getContext('2d');
  const palette={W:[224,225,218],Y:[225,199,35],G:[28,139,68],B:[30,65,167],R:[183,37,32],O:[233,105,22]};
  function paint(colors) {
    context.fillStyle='#151515';context.fillRect(0,0,640,480);
    context.save();context.translate(80,0);context.scale(1.6,1.6);
    colors.forEach((color,i)=>{
      context.fillStyle=`rgb(${palette[color].join(',')})`;
      context.fillRect(34+(i%3)*80,34+Math.floor(i/3)*80,72,72);
    });
    context.restore();
  }
  devices=win.navigator.mediaDevices; originalGetUserMedia=devices.getUserMedia;
  devices.getUserMedia=async constraints=>{
    assert(constraints.audio===false,'Microphone requested');
    const stream=source.captureStream(15);streams.push(stream);return stream;
  };
  $('#scan-start').click();
  for(const face of ['F','R','B','L','U','D']) {
    assert($('#scan-face').value===face,'Wrong center sequence');
    paint(Array(9).fill(DEFAULT_CENTERS[face]));
    await until(()=>!$('#scan-capture').disabled,`Center not stable: ${face}`);
    $('#scan-capture').click();
  }
  assert($('#scan-stage').textContent.startsWith('2.'),'Calibration did not finish');
  pass('Six-center calibration using actual Canvas and a non-square video');
  const facelets=new Cube().move('R U F2').asString();
  const cube=Object.fromEntries(FACES.map((face,i)=>[face,[...facelets.slice(i*9,i*9+9)].map(c=>DEFAULT_CENTERS[c])]));
  paint(cube.F);
  await until(()=>!$('#scan-capture').disabled,'Face did not stabilize');
  assert([...$('#scan-grid').children].map(cell=>cell.dataset.color).join('')===cube.F.join(''),'Live overlay wrong');
  $('#scan-capture').click();$('#scan-transfer').click();
  await until(()=>!$('#edit').hidden,'Partial import failed');
  assert(streams.every(s=>s.getTracks().every(track=>track.readyState==='ended')),'Camera leaked after transfer');
  assert($('.sticker[data-face="U"][data-index="0"]').dataset.color==='empty','Unscanned face not empty');
  pass('Live overlay, partial import and automatic camera release');

  await navigate('#scan');
  assert($('#scan-video').srcObject===null,'Camera restarted without user action');
  $('#scan-start').click();
  for(const face of ['R','B','L','U','D']) {
    paint(cube[face]);
    await until(()=>!$('#scan-capture').disabled,`Face not stable: ${face}`);
    $('#scan-capture').click();
  }
  change('#notation','nk');change('#language','en');
  assert($('#scan-stage').textContent.includes('6 of 6'),'Language switch failed');
  assert($('#scan-face').options[0].textContent.includes('Ф'),'Notation switch failed');
  change('#scan-face','B');paint(cube.B);
  await until(()=>!$('#scan-capture').disabled,'Recapture unavailable');
  $('#scan-capture').click();
  $('#scan-transfer').click();
  await until(()=>!$('#edit').hidden,'Full import failed');
  for(const face of FACES) for(let i=0;i<9;i++) {
    assert($(`.sticker[data-face="${face}"][data-index="${i}"]`).dataset.color===cube[face][i],`Wrong imported cell ${face}${i}`);
  }
  $('#validate').click();
  assert(!!$('#validation-result .valid'),'Captured cube invalid');
  $('#solve').click();
  await until(()=>!$('#guide').hidden,'Scanned cube was not solved');
  assert($('#guide-step').textContent==='Step 1 of 3','Wrong solution length');
  pass('Full scan, rescan, quotas, RU/EN + notation, editor validation and 3-move solution');

  await navigate('#scan');paint(cube.B);$('#scan-start').click();
  await until(()=>$('#scan-video').srcObject!==null,'Camera did not restart');
  await navigate('#edit');
  assert(streams.every(s=>s.getTracks().every(track=>track.readyState==='ended')),'Navigation leaked a track');
  await navigate('#scan');
  const hiddenDescriptor=Object.getOwnPropertyDescriptor(doc,'hidden');
  Object.defineProperty(doc,'hidden',{configurable:true,value:false});
  $('#scan-start').click();await until(()=>$('#scan-video').srcObject!==null,'Camera restart failed');
  Object.defineProperty(doc,'hidden',{configurable:true,value:true});
  doc.dispatchEvent(new win.Event('visibilitychange'));
  assert(streams.every(s=>s.getTracks().every(track=>track.readyState==='ended')),'Hidden tab leaked a track');
  if(hiddenDescriptor)Object.defineProperty(doc,'hidden',hiddenDescriptor);else delete doc.hidden;
  devices.getUserMedia=async()=>{throw new win.DOMException('Denied','NotAllowedError');};
  $('#scan-start').click();
  await until(()=>$('#scan-status').textContent.includes('denied'),'No permission-error message');
  assert(!$('#scan-start').disabled,'Retry disabled after rejection');
  assert(doc.documentElement.scrollWidth<=frame.clientWidth,'Mobile horizontal overflow');
  pass('Navigation/hidden-tab shutdown, permission denial/retry and 390px layout');
  change('#language','ru');change('#notation','intl');
  output.textContent+='\nALL SCANNER BROWSER CHECKS PASSED';
} catch(error) {output.textContent=`${log.join('\n')}\nFAIL ${error.stack}`;}
finally {
  streams.forEach(stream=>stream.getTracks().forEach(track=>track.stop()));
  if(devices && originalGetUserMedia)devices.getUserMedia=originalGetUserMedia;
}
