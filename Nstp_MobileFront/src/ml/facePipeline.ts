export const FACE_PIPELINE_VERSION = 'aligned-v3';
/** Detector coordinates are upright, unmirrored (autoMode=false). Resizer uses contain. */
export function faceOutputGeometry(width:number,height:number,orientation:string,mirrored:boolean,platform:'android'|'ios'='ios') {
 'worklet';
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw new Error('Invalid face coordinate dimensions');
 const scale=Math.min(320/width,240/height);
 const sideways=orientation==='left'||orientation==='right';
 // VisionCamera 5.2.4 on Android maps CameraX 90 to LEFT (and 270 to RIGHT).
 // Resizer 5.2.4 converts LEFT back to 270, the reverse of the ML Kit rotation.
 // Its sideways output is therefore 180 degrees from the detector coordinates.
 // Compose this correction with the shader's raw-X mirroring after rotation.
 return {scale,offsetX:(320-width*scale)/2,offsetY:(240-height*scale)/2,width,height,
  flipX:platform==='android'&&sideways?true:mirrored&&!sideways,
  flipY:platform==='android'&&sideways?!mirrored:mirrored&&sideways};
}
export function faceInGuide(box:{x:number;y:number;width:number;height:number},width:number,height:number):boolean {
 'worklet';
 const nx=(box.x+box.width/2)/width,ny=(box.y+box.height/2)/height;
 return Number.isFinite(nx)&&Number.isFinite(ny)&&Math.pow((nx-.5)/.38,2)+Math.pow((ny-.5)/.42,2)<=1&&box.width/width>=.18&&box.height/height>=.18;
}

/** Map the detected face into the actual centered Camera preview (resizeMode="cover"). */
export function faceInPreviewGuide(
 box:{x:number;y:number;width:number;height:number},width:number,height:number,
 previewWidth:number,previewHeight:number,guideWidth=260,guideHeight=320,
):boolean {
 'worklet';
 return assessPreviewGuide(box,width,height,previewWidth,previewHeight,guideWidth,guideHeight).inside;
}

/** Detector boxes include padding and jitter; the visible guide is an aiming aid. */
export function assessPreviewGuide(
 box:{x:number;y:number;width:number;height:number},width:number,height:number,
 previewWidth:number,previewHeight:number,guideWidth=260,guideHeight=320,guideAllowance=.55,
):{inside:boolean;message:string} {
 'worklet';
 if(![box.x,box.y,box.width,box.height,width,height,previewWidth,previewHeight,guideWidth,guideHeight].every(Number.isFinite)||
    box.width<=0||box.height<=0||width<=0||height<=0||previewWidth<=0||previewHeight<=0||guideWidth<=0||guideHeight<=0)return {inside:false,message:'Preparing the camera guide…'};
 if(box.x<0||box.y<0||box.x+box.width>width||box.y+box.height>height)return {inside:false,message:'Move a little farther away so your whole face is visible'};
 const scale=Math.max(previewWidth/width,previewHeight/height);
 const offsetX=(previewWidth-width*scale)/2,offsetY=(previewHeight-height*scale)/2;
 const cx=(box.x+box.width/2)*scale+offsetX,cy=(box.y+box.height/2)*scale+offsetY;
 const halfWidth=box.width*scale/2,halfHeight=box.height*scale/2;
 if(halfHeight*2<guideHeight*.35)return {inside:false,message:'Move a little closer to the camera'};
 // Ten percent positioning allowance avoids resets at the painted border.
 // This changes framing only: crop bounds, liveness and identity checks remain enforced.
 const rx=guideWidth*guideAllowance,ry=guideHeight*guideAllowance;
 if(halfWidth>rx||halfHeight>ry)return {inside:false,message:'Move the phone a little farther away'};
 const points=[[cx-halfWidth,cy],[cx+halfWidth,cy],[cx,cy-halfHeight],[cx,cy+halfHeight]];
 const inside=points.every(p=>Math.pow((p[0]-previewWidth/2)/rx,2)+Math.pow((p[1]-previewHeight/2)/ry,2)<=1);
 return {inside,message:inside?'Face positioned. Hold still':cy>previewHeight/2+guideHeight*.1?'Move your face a little higher in the oval':cy<previewHeight/2-guideHeight*.1?'Move your face a little lower in the oval':'Center your face in the oval'};
}
/** Preserve aspect ratio, level the eye line, and undo native output mirroring. */
export function alignedFaceCrop(buffer:Uint8Array,box:{x:number;y:number;width:number;height:number},width:number,height:number,orientation:string,mirrored:boolean,eyes?:{left?:{x:number;y:number};right?:{x:number;y:number}},platform:'android'|'ios'='ios',outSize=112):Uint8Array {
 'worklet';
 if(buffer.length!==320*240*3||box.width<=0||box.height<=0)throw new Error('Invalid face crop');
 if(outSize!==112&&outSize!==224)throw new Error('Invalid face crop output size');
 const g=faceOutputGeometry(width,height,orientation,mirrored,platform),out=new Uint8Array(outSize*outSize*3);
 let angle=0;
 if(eyes?.left&&eyes?.right){const a=eyes.left.x<eyes.right.x?eyes.left:eyes.right,b=eyes.left.x<eyes.right.x?eyes.right:eyes.left;angle=Math.atan2(b.y-a.y,b.x-a.x);if(!Number.isFinite(angle)||Math.abs(angle)>Math.PI/6)throw new Error('Keep your head upright');}
 const cx=box.x+box.width/2,cy=box.y+box.height/2,side=Math.max(box.width,box.height)*1.2,cos=Math.cos(angle),sin=Math.sin(angle);
 for(let y=0;y<outSize;y++)for(let x=0;x<outSize;x++){
  const dx=((x+.5)/outSize-.5)*side,dy=((y+.5)/outSize-.5)*side;
  let ux=cx+dx*cos-dy*sin,uy=cy+dx*sin+dy*cos;
  if(ux<0||uy<0||ux>=width||uy>=height)throw new Error('Move your whole face inside the guide');
  if(g.flipX)ux=width-ux;if(g.flipY)uy=height-uy;
  const px=Math.max(0,Math.min(319,ux*g.scale+g.offsetX-.5)),py=Math.max(0,Math.min(239,uy*g.scale+g.offsetY-.5));
  const x0=Math.floor(px),y0=Math.floor(py),x1=Math.min(319,x0+1),y1=Math.min(239,y0+1),wx=px-x0,wy=py-y0;
  for(let c=0;c<3;c++){const top=buffer[(y0*320+x0)*3+c]*(1-wx)+buffer[(y0*320+x1)*3+c]*wx,bot=buffer[(y1*320+x0)*3+c]*(1-wx)+buffer[(y1*320+x1)*3+c]*wx;out[(y*outSize+x)*3+c]=Math.round(top*(1-wy)+bot*wy);}
 }
 return out;
}

/** iOS detector returns raw-buffer coordinates; Android returns ML Kit upright coordinates. */
export function uprightDetection(box:{x:number;y:number;width:number;height:number},landmarks:{LEFT_EYE?:{x:number;y:number};RIGHT_EYE?:{x:number;y:number}}|undefined,width:number,height:number,orientation:string,rawCoordinates:boolean) {
 'worklet';
 const rotate=(p:{x:number;y:number})=>{if(!rawCoordinates||orientation==='up')return p;if(orientation==='right')return {x:height-p.y,y:p.x};if(orientation==='down')return {x:width-p.x,y:height-p.y};return {x:p.y,y:width-p.x};};
 const corners=[rotate({x:box.x,y:box.y}),rotate({x:box.x+box.width,y:box.y}),rotate({x:box.x,y:box.y+box.height}),rotate({x:box.x+box.width,y:box.y+box.height})];
 const xs=corners.map(p=>p.x),ys=corners.map(p=>p.y),x=Math.min(...xs),y=Math.min(...ys),sideways=rawCoordinates&&(orientation==='right'||orientation==='left');
 return {box:{x,y,width:Math.max(...xs)-x,height:Math.max(...ys)-y},width:sideways?height:width,height:sideways?width:height,eyes:{left:landmarks?.LEFT_EYE?rotate(landmarks.LEFT_EYE):undefined,right:landmarks?.RIGHT_EYE?rotate(landmarks.RIGHT_EYE):undefined}};
}
