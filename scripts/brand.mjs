import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const sizes=[16,24,32,48,64,128,256];
function crc(bytes) {
  let value=0xffffffff;
  for (const byte of bytes) {
    value^=byte;
    for (let bit=0;bit<8;bit++) value=(value>>>1)^((value&1)?0xedb88320:0);
  }
  return (value^0xffffffff)>>>0;
}
function chunk(name,data) {
  const label=Buffer.from(name);
  const out=Buffer.alloc(12+data.length);
  out.writeUInt32BE(data.length);label.copy(out,4);data.copy(out,8);
  out.writeUInt32BE(crc(out.subarray(4,-4)),out.length-4);
  return out;
}
const segment=(x,y,ax,ay,bx,by)=>{
  const frac=Math.max(0,Math.min(1,((x-ax)*(bx-ax)+(y-ay)*(by-ay))/((bx-ax)**2+(by-ay)**2)));
  return Math.hypot(x-ax-frac*(bx-ax),y-ay-frac*(by-ay));
};
function sample(x,y) {
  const a=Math.atan2(y-32,x-32);
  const theta=a<0?a+2*Math.PI:a;
  const ring=theta<1.5*Math.PI?Math.abs(Math.hypot(x-32,y-32)-24):Math.min(Math.hypot(x-56,y-32),Math.hypot(x-32,y-8));
  const width=Math.min(ring,segment(x,y,32,8,37,8),segment(x,y,22,24,32,42),segment(x,y,32,42,47,16));
  return Math.max(2.8-width,1.2-Math.min(segment(x,y,52.5,10.5,52.5,18.5),segment(x,y,48.5,14.5,56.5,14.5)));
}
function pixel(x,y,size) {
  let alpha=0;
  for (let i=0;i<4;i++) for (let j=0;j<4;j++) if (sample((x+(i+.5)/4)*64/size,(y+(j+.5)/4)*64/size)>=0) alpha++;
  const t=(x+size-y)/(2*size);
  return [Math.round(139+t*29),Math.round(92-t*7),Math.round(246+t),Math.round(255*alpha/16)];
}
function png(size) {
  const head=Buffer.alloc(13);head.writeUInt32BE(size,0);head.writeUInt32BE(size,4);head[8]=8;head[9]=6;
  const scan=Buffer.alloc(size*(size*4+1));
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) scan.set(pixel(x,y,size),y*(size*4+1)+1+x*4);
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',deflateSync(scan)),chunk('IEND',Buffer.alloc(0))]);
}
const images=sizes.map(png);
const ico=Buffer.alloc(6+16*sizes.length);
ico.writeUInt16LE(1,2);ico.writeUInt16LE(sizes.length,4);
let offset=ico.length;
for (const [i,size] of sizes.entries()) {
  const p=6+i*16;
  ico[p]=ico[p+1]=size%256;ico.writeUInt16LE(1,p+4);ico.writeUInt16LE(32,p+6);
  ico.writeUInt32LE(images[i].length,p+8);ico.writeUInt32LE(offset,p+12);offset+=images[i].length;
}
writeFileSync('assets/icon.ico',Buffer.concat([ico,...images]));
writeFileSync('assets/logo.png',images.at(-1));
const w=164,h=314,pitch=Math.ceil(w*3/4)*4,bmp=Buffer.alloc(54+pitch*h);
bmp.write('BM');bmp.writeUInt32LE(bmp.length,2);bmp.writeUInt32LE(54,10);bmp.writeUInt32LE(40,14);
bmp.writeInt32LE(w,18);bmp.writeInt32LE(h,22);bmp.writeUInt16LE(1,26);bmp.writeUInt16LE(24,28);
for(let y=0;y<h;y++) for(let x=0;x<w;x++){
  const d=Math.hypot((x-82)/1.2,y-112);
  const glow=Math.exp(-d/37);
  const [r,g,b,a]=x>=44&&x<120&&y>=74&&y<150?pixel(x-44,y-74,76):[0,0,0,0];
  const t=a/255,p=54+(h-y-1)*pitch+x*3;
  bmp[p]=Math.round((12+40*glow)*(1-t)+b*t);
  bmp[p+1]=Math.round((8+10*glow)*(1-t)+g*t);
  bmp[p+2]=Math.round((8+26*glow)*(1-t)+r*t);
}
writeFileSync('assets/install.bmp',bmp);
