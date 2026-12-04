import test from 'node:test';
import assert from 'node:assert/strict';
import Cube from '../lib/cubejs/cube.js';
import { FACES, COLORS, DEFAULT_CENTERS, createState } from '../js/state.js';
import { validateCube } from '../js/validator.js';
const cv = await import('../js/scanner-colors.js').catch(() => ({}));
const stateModule = await import('../js/state.js');
const palette = { W: [224,225,218], Y: [225,199,35], G: [28,139,68], B: [30,65,167], R: [183,37,32], O: [233,105,22] };

test('sRGB converts to D65 Lab reference values and separates similar centers', () => {
  assert.equal(typeof cv.rgbToLab, 'function');
  for (const [rgb, expected] of [[[0,0,0],[0,0,0]], [[255,255,255],[100,0,0]], [[255,0,0],[53.24,80.09,67.20]]]) {
    cv.rgbToLab(rgb).forEach((value,i) => assert.ok(Math.abs(value-expected[i]) < 0.05));
  }
  assert.equal(cv.deltaE([1,2,3], [1,2,3]), 0);
  assert.equal(cv.paletteSeparated(palette), true);
  assert.equal(cv.paletteSeparated({ ...palette, O: palette.R }), false);
  for (const color of COLORS) for (const exposure of [0.8, 1, 1.08]) {
    const sample = palette[color].map(value => Math.min(255, value * exposure));
    assert.equal(cv.rankColors(sample, palette)[0].color, color);
  }
});

test('sampling ignores grid borders and sparse glare without discarding white stickers', () => {
  assert.equal(typeof cv.sampleGrid, 'function');
  const width = 300, data = new Uint8ClampedArray(width * width * 4);
  for (let y=0; y<width; y++) for(let x=0; x<width; x++) {
    const cellX=(x-30)%80, cellY=(y-30)%80;
    const inside=x>=30 && x<270 && y>=30 && y<270 && cellX>8 && cellX<72 && cellY>8 && cellY<72;
    const color = inside ? (Math.floor((x-30)/80) === 0 ? palette.W : palette.O) : [0,0,0];
    const rgb = inside && x%13===0 ? [255,255,255] : color;
    data.set([...rgb,255],(y*width+x)*4);
  }
  const samples = cv.sampleGrid({ data, width, height:width });
  assert.equal(samples.length,9);
  samples.forEach((sample,i)=>sample.rgb.forEach((channel,c)=>assert.ok(Math.abs(channel-(i%3===0?palette.W:palette.O)[c])<2)));
});

test('confidence assignment reserves eight stickers per color and replaces a recaptured face', () => {
  assert.equal(typeof cv.classifyFaces, 'function');
  const captures = Object.fromEntries(FACES.map(face=>[face,Array.from({length:9},()=>palette[DEFAULT_CENTERS[face]])]));
  captures.L[0] = [200,65,28]; // ambiguous red/orange loses red capacity to eight certain reds
  const result = cv.classifyFaces(captures,palette);
  for (const color of COLORS) assert.equal(result.counts[color],9);
  assert.equal(result.cube.L[0], 'O');
  assert.ok(result.uncertain.some(cell=>cell.face==='L' && cell.index===0));
  const partial = cv.classifyFaces({F:captures.F},palette);
  assert.equal(partial.cube.U[0],null);
  assert.equal(partial.cube.U[4],'W');
  const replaced = cv.classifyFaces({F:Array.from({length:9},()=>palette.R)},palette);
  assert.equal(replaced.counts.R,9);
  assert.equal(replaced.cube.F[4],'G');
});

test('a nearest center with a poor absolute match is not accepted',()=>{
  assert.equal(typeof cv.centerMatches,'function');
  assert.equal(cv.rankColors([255,0,255],palette)[0].color,'B');
  assert.equal(cv.centerMatches([255,0,255],'B',palette),false);
  assert.equal(cv.centerMatches(palette.B,'R',palette),false);
  assert.equal(cv.centerMatches(palette.B,'B',palette),true);
});

test('captured legal cube maps back to all 54 editor cells under exposure changes', () => {
  assert.equal(typeof cv.classifyFaces, 'function');
  const facelets = new Cube().move("R U F2 L' B D2").asString();
  const captures = Object.fromEntries(FACES.map((face,f)=>[face,[...facelets.slice(f*9,f*9+9)].map((value,i)=>
    palette[DEFAULT_CENTERS[value]].map(v=>Math.round(v*(0.9+(i%3)*0.05))))]));
  const {cube} = cv.classifyFaces(captures,palette);
  assert.equal(validateCube(cube).valid,true);
  assert.deepEqual(FACES.flatMap(face=>cube[face]),[...facelets].map(face=>DEFAULT_CENTERS[face]));
});

test('scan import is atomic, copies arrays and allows partial scans for manual editing', () => {
  assert.equal(typeof stateModule.applyScannedCube,'function');
  const state=createState(), original=structuredClone(state);
  assert.throws(()=>stateModule.applyScannedCube(state,{U:['X']}),/INVALID_SCAN/);
  assert.deepEqual(state,original);
  const cube=cv.classifyFaces({F:Array.from({length:9},()=>palette.G)},palette).cube;
  stateModule.applyScannedCube(state,cube);
  cube.F[0]='R';
  assert.equal(state.cube.F[0],'G');
  assert.equal(state.cube.U[0],null);
  assert.deepEqual(state.settings,original.settings);
});
