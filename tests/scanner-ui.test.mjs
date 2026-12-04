import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import Cube from '../lib/cubejs/cube.js';
import { createScanner } from '../js/scanner.js';
import { DEFAULT_CENTERS, FACES, createState, applyScannedCube } from '../js/state.js';
import { validateCube } from '../js/validator.js';

// DOM/camera boundaries only: run the real scanner and CV code on synthetic pixels.
class Element extends EventTarget {
  constructor() {super();this.children=[];this.dataset={};this.value='';this.hidden=false;this.disabled=false;
    const classes=new Set();this.classList={toggle:(name,on)=>{if(on)classes.add(name);else classes.delete(name);},contains:name=>classes.has(name)};}
  append(child){this.children.push(child);}
  get options(){return this.children;}
  click(){if(!this.disabled)this.dispatchEvent(new Event('click'));}
  pause(){}
  async play(){}
}
const palette={W:[224,225,218],Y:[225,199,35],G:[28,139,68],B:[30,65,167],R:[183,37,32],O:[233,105,22]};

test('scanner UI calibrates, captures, rescans and transfers real CV results; hidden tabs release the camera', async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
  const ru=JSON.parse(await readFile(new URL('../i18n/ru.json',import.meta.url),'utf8'));
  const en=JSON.parse(await readFile(new URL('../i18n/en.json',import.meta.url),'utf8'));
  const nodes=Object.fromEntries([...html.matchAll(/id="(scan[^"]*)"/g)].map(([,id])=>[id,new Element()]));
  const root=nodes.scan;root.querySelector=selector=>nodes[selector.slice(1)];
  const doc=Object.assign(new EventTarget(),{hidden:false,createElement:()=>new Element()});
  const win=new EventTarget(), streams=[];
  const descriptors=Object.fromEntries(['document','window','navigator','isSecureContext'].map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
  t.after(()=>{for(const [name,descriptor] of Object.entries(descriptors)) {
    if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];
  }});
  for(const [name,value] of Object.entries({document:doc,window:win,isSecureContext:true,navigator:{mediaDevices:{
    getUserMedia:async()=>{
      const track=Object.assign(new EventTarget(),{stopped:false,stop(){this.stopped=true;}});
      const stream={getTracks:()=>[track]};streams.push(stream);return stream;
    },
  }}}))Object.defineProperty(globalThis,name,{configurable:true,value});
  const video=nodes['scan-video'];Object.assign(video,{readyState:4,videoWidth:640,videoHeight:480,currentTime:0});
  let pixels, crop;
  nodes['scan-canvas'].getContext=()=>({drawImage:(...args)=>{crop=args.slice(1);},getImageData:()=>pixels});
  const paint=colors=>{
    const data=new Uint8ClampedArray(300*300*4);
    for(let y=0;y<300;y++)for(let x=0;x<300;x++){
      const i=Math.floor((y-30)/80)*3+Math.floor((x-30)/80);
      const color=x>=30 && x<270 && y>=30 && y<270 ? colors[i] : 'B';
      data.set([...(Array.isArray(color)?color:palette[color]),255],(y*300+x)*4);
    }
    pixels={data,width:300,height:300};
  };
  const pump=()=>{for(let i=0;i<4;i++){video.currentTime+=0.1;t.mock.timers.tick(100);}};
  const state=createState(), settings=state.settings;
  let transferred;
  const translate=(key,values={})=>{
    const value=key.split('.').reduce((obj,part)=>obj?.[part],settings.lang==='ru'?ru:en);
    assert.equal(typeof value,'string',`Missing translation ${key}`);
    return value.replace(/\{(\w+)\}/g,(_,name)=>values[name]??`{${name}}`);
  };
  const scanner=createScanner({root,settings,t:translate,onTransfer:(cube,uncertain)=>{
    transferred={cube,uncertain};applyScannedCube(state,cube);
  }});
  t.after(()=>scanner.stop());
  paint(Array(9).fill('G'));scanner.render();nodes['scan-start'].click();
  await Promise.resolve();await Promise.resolve();
  for(const face of ['F','R','B','L','U','D']){
    assert.equal(nodes['scan-face'].value,face);
    paint(Array(9).fill(DEFAULT_CENTERS[face]));pump();
    assert.equal(nodes['scan-capture'].disabled,false,face);
    nodes['scan-capture'].click();
  }
  assert.match(nodes['scan-stage'].textContent,/2\./);
  assert.deepEqual(crop,[80,0,480,480,0,0,300,300]);
  const facelets=new Cube().move('R U F2').asString();
  const cube=Object.fromEntries(FACES.map((face,i)=>[face,[...facelets.slice(i*9,i*9+9)].map(c=>DEFAULT_CENTERS[c])]));
  for(const face of ['F','R','B','L','U','D']){
    paint(cube[face]);pump();
    assert.equal(nodes['scan-capture'].disabled,false,face);
    nodes['scan-capture'].click();
  }
  nodes['scan-transfer'].click();
  assert.deepEqual(state.cube,cube);
  assert.equal(validateCube(state.cube).valid,true);
  assert.equal(transferred.uncertain.length,0);
  assert.ok(streams.every(s=>s.getTracks().every(track=>track.stopped)));

  nodes['scan-face'].value='B';nodes['scan-face'].dispatchEvent(new Event('change'));
  const bad=[...cube.B];bad[0]=[255,0,255];paint(bad);
  nodes['scan-start'].click();await Promise.resolve();await Promise.resolve();pump();
  nodes['scan-capture'].click();
  assert.match(nodes['scan-uncertain'].textContent,/\d/);
  nodes['scan-transfer'].click();
  assert.ok(transferred.uncertain.length>0);
  settings.lang='en';settings.notation='nk';scanner.render();
  assert.match(nodes['scan-stage'].textContent,/6 of 6/);
  assert.match(nodes['scan-face'].options[0].textContent,/Ф/);

  nodes['scan-start'].click();await Promise.resolve();await Promise.resolve();
  doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(video.srcObject,null);
  assert.ok(streams.every(s=>s.getTracks().every(track=>track.stopped)));
});
