import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
const dir=path.resolve('build');
fs.mkdirSync(dir,{recursive:true});
const png=path.join(dir,'icon.png'), ico=path.join(dir,'icon.ico');
if (!fs.existsSync(png)) {
  const n=256, raw=Buffer.alloc(n*(1+n*4));
  for(let y=0;y<n;y++) for(let x=0;x<n;x++){
    const i=y*(1+n*4)+1+x*4;
    const dx=x-128,dy=y-128;
    const rounded=Math.hypot(Math.max(Math.abs(dx)-88,0),Math.max(Math.abs(dy)-88,0))<35;
    const tooth=(Math.pow((x-103)/34,2)+Math.pow((y-92)/35,2)<1 || Math.pow((x-153)/34,2)+Math.pow((y-92)/35,2)<1 || (x>76&&x<180&&y>=92&&y<135) || (y>=125&&y<190&&(Math.abs(x-(98+(y-125)*0.18))<15*(190-y)/65 || Math.abs(x-(158-(y-125)*0.18))<15*(190-y)/65)));
    const gold=tooth && y>118 && y<124;
    const c=tooth?(gold?[199,167,108]:[255,250,239]):[23+Math.floor(y/18),48+Math.floor(y/15),72+Math.floor(y/12)];
    raw[i]=c[0];raw[i+1]=c[1];raw[i+2]=c[2];raw[i+3]=rounded?255:0;
  }
  function crc(b){let c=0xffffffff;for(const v of b){c^=v;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
  function chunk(t,d){const a=Buffer.from(t),b=Buffer.alloc(d.length+12);b.writeUInt32BE(d.length);a.copy(b,4);d.copy(b,8);b.writeUInt32BE(crc(Buffer.concat([a,d])),8+d.length);return b;}
  const h=Buffer.alloc(13);h.writeUInt32BE(n,0);h.writeUInt32BE(n,4);h[8]=8;h[9]=6;
  fs.writeFileSync(png,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',h),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]));
}
if(!fs.existsSync(ico)){
 const b=fs.readFileSync(png),h=Buffer.alloc(22);h.writeUInt16LE(1,2);h.writeUInt16LE(1,4);h.writeUInt16LE(1,10);h.writeUInt16LE(32,12);h.writeUInt32LE(b.length,14);h.writeUInt32LE(22,18);fs.writeFileSync(ico,Buffer.concat([h,b]));
}
console.log('Windows icons ready');
