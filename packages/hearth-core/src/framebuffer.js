export const WASM4_MEMORY={palette:0x04,drawColors:0x14,gamepads:0x16,framebuffer:0xa0,width:160,height:160,bytes:6400};
export function setPixel2bpp(buffer,x,y,color){
  if(x<0||y<0||x>=160||y>=160)return;
  const pixel=y*160+x,byteOffset=0xa0+(pixel>>2),shift=(pixel&3)*2;
  buffer[byteOffset]=(buffer[byteOffset]&~(3<<shift))|((color&3)<<shift);
}
export function fillRect2bpp(buffer,x,y,width,height,color){
  const left=Math.max(0,Math.trunc(x)),top=Math.max(0,Math.trunc(y)),right=Math.min(160,Math.trunc(x+width)),bottom=Math.min(160,Math.trunc(y+height));
  for(let py=top;py<bottom;py++)for(let px=left;px<right;px++)setPixel2bpp(buffer,px,py,color);
}
export function drawWasm4Rect(buffer,x,y,width,height){
  const view=new DataView(buffer.buffer,buffer.byteOffset,buffer.byteLength);const colors=view.getUint16(0x14,true);const color=colors&15;if(color===0)return;
  fillRect2bpp(buffer,x,y,width,height,color-1);
}
export function framebufferView(buffer){return buffer.subarray(0xa0,0xa0+6400);}
export function rgbaFrame(buffer){
  const view=new DataView(buffer.buffer,buffer.byteOffset,buffer.byteLength);const palette=Array.from({length:4},(_,i)=>view.getUint32(4+i*4,true));
  const rgba=new Uint8ClampedArray(160*160*4),frame=framebufferView(buffer);
  for(let pixel=0;pixel<160*160;pixel++){
    const idx=(frame[pixel>>2]>>((pixel&3)*2))&3,color=palette[idx],offset=pixel*4;
    rgba[offset]=(color>>>16)&255;rgba[offset+1]=(color>>>8)&255;rgba[offset+2]=color&255;rgba[offset+3]=255;
  }
  return rgba;
}
