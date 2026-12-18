import {assessPreviewGuide} from './facePipeline';

type Point = {x:number;y:number};
type Box = Point & {width:number;height:number};

/** Preflight the existing crop geometry, without changing the embedding pixels. */
export function assessRegistrationGuide(box:Box, width:number, height:number, previewWidth:number, previewHeight:number,
  eyes?:{left?:Point;right?:Point}):{inside:boolean;message:string} {
  'worklet';
  const guide = assessPreviewGuide(box,width,height,previewWidth,previewHeight,260,320,0.60);
  if (![box.x,box.y,box.width,box.height,width,height].every(Number.isFinite) || box.width<=0 || box.height<=0 || width<=0 || height<=0) return guide;
  let angle=0;
  if(eyes?.left&&eyes?.right){
    const a=eyes.left.x<eyes.right.x?eyes.left:eyes.right,b=eyes.left.x<eyes.right.x?eyes.right:eyes.left;
    angle=Math.atan2(b.y-a.y,b.x-a.x);
    if(!Number.isFinite(angle)||Math.abs(angle)>Math.PI/6)return {inside:false,message:'Keep your head upright'};
  }
  // Same 1.2-padded square and sample-centre extent as alignedFaceCrop.
  const extent=Math.max(box.width,box.height)*1.2/2*(111/112)*(Math.abs(Math.cos(angle))+Math.abs(Math.sin(angle)));
  const cx=box.x+box.width/2,cy=box.y+box.height/2;
  if(cx-extent<0||cy-extent<0||cx+extent>=width||cy+extent>=height)
    return {inside:false,message:'Move the phone a little farther away and keep your whole face visible'};
  return guide;
}

/** Presentation-only stability; these values never authorize a crop or hold. */
export class RegistrationFeedback {
  private identity:number|undefined;
  private goodAt:number|null=null;
  private badAt:number|null=null;
  private green=false;
  private shown='';
  private shownAt=0;
  private candidate='';
  private candidateAt=0;

  reset(){this.identity=undefined;this.goodAt=null;this.badAt=null;this.green=false;this.shown='';this.shownAt=0;this.candidate='';this.candidateAt=0;}

  observe(at:number,count:number,trackingId:number|undefined,positioned:boolean,prompt:string){
    const invalid=count!==1||!Number.isFinite(trackingId);
    const changed=this.identity!==undefined&&this.identity!==trackingId;
    if(invalid||changed){this.green=false;this.goodAt=null;this.badAt=null;}
    this.identity=invalid?undefined:trackingId;
    if(!invalid&&positioned){
      this.badAt=null;
      if(this.goodAt===null)this.goodAt=at;
      if(at-this.goodAt>=300)this.green=true;
    }else{
      this.goodAt=null;
      if(this.badAt===null)this.badAt=at;
      if(at-this.badAt>=500)this.green=false;
    }
    if(!this.shown||invalid||changed){this.shown=prompt;this.shownAt=at;this.candidate='';}
    else if(prompt===this.shown)this.candidate='';
    else{
      if(prompt!==this.candidate){this.candidate=prompt;this.candidateAt=at;}
      if(at-this.shownAt>=700&&at-this.candidateAt>=150){this.shown=prompt;this.shownAt=at;this.candidate='';}
    }
    return {inside:this.green,prompt:this.shown};
  }
}
