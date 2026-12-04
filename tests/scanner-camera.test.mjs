import test from 'node:test';
import assert from 'node:assert/strict';
const scanner = await import('../js/scanner.js').catch(()=>({}));
function fixture(getUserMedia, active=()=>true) {
  const statuses=[], frames=[];
  const video=Object.assign(new EventTarget(),{srcObject:null,videoWidth:640,videoHeight:480,readyState:4,play:async()=>{},pause(){}});
  const camera=scanner.createCamera({video,mediaDevices:{getUserMedia},secure:true,isActive:active,
    onStatus:status=>statuses.push(status),onFrame:value=>frames.push(value)});
  return {camera,video,statuses,frames};
}
function stream() {
  const track={stopped:false,stop(){this.stopped=true;},addEventListener(type,callback){this[type]=callback;}};
  return {track,getTracks:()=>[track]};
}
test('camera stops a late permission grant after navigation and cannot attach the old stream', async()=>{
  assert.equal(typeof scanner.createCamera,'function');
  let grant;
  const late=stream(), view=fixture(()=>new Promise(resolve=>{grant=resolve;}));
  const pending=view.camera.start();
  view.camera.stop();
  grant(late);
  await pending;
  assert.equal(late.track.stopped,true);
  assert.equal(view.video.srcObject,null);
  assert.equal(view.frames.length,0);
});
test('camera requests environment video without audio, stops on hidden state and retries', async t=>{
  assert.equal(typeof scanner.createCamera,'function');
  let visible=true, requested;
  const streams=[];
  const view=fixture(async constraints=>{requested=constraints;const next=stream();streams.push(next);return next;},()=>visible);
  t.after(()=>view.camera.stop());
  await view.camera.start();
  assert.equal(requested.audio,false);
  assert.equal(requested.video.facingMode,'environment');
  assert.ok(view.frames.length>0);
  visible=false; view.camera.stop();
  assert.equal(streams[0].track.stopped,true);
  assert.equal(view.video.srcObject,null);
  visible=true;
  await view.camera.start();
  assert.equal(streams.length,2);
  streams[1].track.ended();
  assert.equal(streams[1].track.stopped,true);
  assert.equal(view.statuses.at(-1),'scanCameraEnded');
});
test('denied, missing and busy camera errors are localized codes and release failed playback streams', async()=>{
  assert.equal(typeof scanner.createCamera,'function');
  for(const [name,code] of [['NotAllowedError','scanDenied'],['NotFoundError','scanMissing'],['NotReadableError','scanBusy']]) {
    const view=fixture(async()=>{throw Object.assign(new Error(),{name});});
    await view.camera.start();
    assert.equal(view.statuses.at(-1),code);
    assert.equal(view.video.srcObject,null);
  }
  const media=stream(), view=fixture(async()=>media);
  view.video.play=async()=>{throw new Error('playback failure');};
  await view.camera.start();
  assert.equal(media.track.stopped,true);
  assert.equal(view.statuses.at(-1),'scanFailed');
});
test('insecure context never requests camera access', async()=>{
  assert.equal(typeof scanner.createCamera,'function');
  let requested=false, status;
  const camera=scanner.createCamera({video:{pause(){}},secure:false,mediaDevices:{getUserMedia(){requested=true;}},
    isActive:()=>true,onStatus:value=>{status=value;},onFrame(){}});
  await camera.start();
  assert.equal(requested,false);
  assert.equal(status,'scanSecure');
});

test('video decoding errors stop the current stream and allow a clean retry', async t=>{
  const streams=[], view=fixture(async()=>{const media=stream();streams.push(media);return media;});
  t.after(()=>view.camera.stop());
  await view.camera.start();
  view.video.readyState=0;
  view.video.dispatchEvent(new Event('error'));
  assert.equal(streams[0].track.stopped,true);
  assert.equal(view.video.srcObject,null);
  assert.equal(view.statuses.at(-1),'scanFailed');
  view.video.readyState=4;
  await view.camera.start();
  assert.equal(view.video.srcObject,streams[1]);
});

test('a grant received after becoming inactive clears the starting status immediately', async t=>{
  let active=true, grant;
  const media=stream(), view=fixture(()=>new Promise(resolve=>{grant=resolve;}),()=>active);
  t.after(()=>view.camera.stop());
  const pending=view.camera.start();
  active=false;grant(media);await pending;
  assert.equal(media.track.stopped,true);
  assert.equal(view.statuses.at(-1),'scanCameraOff');
  view.camera.stop();
});
