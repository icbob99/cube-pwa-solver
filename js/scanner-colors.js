import { FACES, COLORS, DEFAULT_CENTERS } from './state.js';

// sRGB -> XYZ (D65) -> CIELAB. Palette and samples use the same white point.
export function rgbToLab(rgb) {
  const [r,g,b] = rgb.map(value => {
    const v = value / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const xyz = [(r*0.4124564+g*0.3575761+b*0.1804375)/0.95047,
    r*0.2126729+g*0.7151522+b*0.0721750,
    (r*0.0193339+g*0.1191920+b*0.9503041)/1.08883];
  const [x,y,z] = xyz.map(v => v > 216/24389 ? Math.cbrt(v) : (24389/27*v+16)/116);
  return [116*y-16, 500*(x-y), 200*(y-z)];
}

export const deltaE = (a,b) => Math.hypot(...a.map((value,i) => value-b[i]));
const chromaticity = rgb => rgb.map(value => value / (rgb.reduce((a,b)=>a+b,0) || 1));

export function rankColors(rgb, palette) {
  const lab = rgbToLab(rgb), chroma = chromaticity(rgb);
  return Object.entries(palette).map(([color,reference]) => ({ color,
    distance: 0.55 * deltaE(lab,rgbToLab(reference)) + 70 * deltaE(chroma,chromaticity(reference)),
  })).sort((a,b)=>a.distance-b.distance);
}

export function paletteSeparated(palette) {
  const references = Object.values(palette).map(rgbToLab);
  return references.every((value,i)=>references.slice(i+1).every(other=>deltaE(value,other)>=8));
}

export function centerMatches(rgb, color, palette) {
  const [best,next]=rankColors(rgb,palette);
  return best.color===color && best.distance<=25 && next.distance-best.distance>=5;
}

// Image and overlay share a centered square and a target inset of 10%.
export function sampleGrid({ data, width, height }) {
  if (width !== height || width < 30 || data.length !== width*height*4) throw new Error('INVALID_FRAME');
  const cell = width*0.8/3;
  return Array.from({length:9},(_,index)=>{
    const cx=width*0.1+(index%3+0.5)*cell, cy=height*0.1+(Math.floor(index/3)+0.5)*cell;
    const pixels=[];
    for(let y=Math.ceil(cy-cell*0.22); y<cy+cell*0.22; y+=2) {
      for(let x=Math.ceil(cx-cell*0.22); x<cx+cell*0.22; x+=2) {
        const offset=(y*width+x)*4;
        pixels.push([data[offset],data[offset+1],data[offset+2]]);
      }
    }
    const brightness = rgb=>rgb[0]+rgb[1]+rgb[2];
    pixels.sort((a,b)=>brightness(a)-brightness(b));
    const trim=Math.floor(pixels.length*0.2), kept=pixels.slice(trim,pixels.length-trim);
    const rgb=[0,1,2].map(c=>kept.reduce((sum,p)=>sum+p[c],0)/kept.length);
    const spread=kept.reduce((sum,p)=>sum+Math.hypot(...p.map((v,c)=>v-rgb[c])),0)/kept.length;
    return {rgb,spread};
  });
}

export function classifyFaces(captures, palette) {
  if (!COLORS.every(color=>Array.isArray(palette[color]) && palette[color].length===3)) throw new Error('UNCALIBRATED');
  const cube=Object.fromEntries(FACES.map(face=>[face,Array.from({length:9},(_,i)=>i===4?DEFAULT_CENTERS[face]:null)]));
  const counts=Object.fromEntries(COLORS.map(color=>[color,1]));
  const entries=[], uncertain=[];
  for(const face of FACES) {
    if (!captures[face]) continue;
    captures[face].forEach((rgb,index)=>{
      if (index===4) return;
      const ranking=rankColors(rgb,palette);
      entries.push({face,index,ranking,confidence:ranking[1].distance-ranking[0].distance});
    });
  }
  entries.sort((a,b)=>b.confidence-a.confidence);
  for(const entry of entries) {
    const match=entry.ranking.find(candidate=>counts[candidate.color]<9);
    if (!match) throw new Error('SCAN_CAPACITY');
    cube[entry.face][entry.index]=match.color;
    counts[match.color]++;
    if (match!==entry.ranking[0] || entry.confidence<5 || match.distance>25) uncertain.push({face:entry.face,index:entry.index});
  }
  return {cube,counts,uncertain};
}
