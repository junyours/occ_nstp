// Interactive camera check, not a certified presentation-attack detector.
export interface FaceObservation { count:number; trackingId?:number; yaw:number; leftEye?:number; rightEye?:number; centered:boolean; guidance?:string; at:number }
export type LiveStep='center'|'blink'|'reopen'|'passed';
export class FaceLiveness {
  step:LiveStep='center';private identity:number|undefined;private started=0;private hold=0;private last=0;private closed=0;private passedAt=0;private hint='';
  private eyesOpen=false;
  constructor(private mode:'register'|'recognize'='recognize'){}
  reset(hint=''){this.step='center';this.identity=undefined;this.started=0;this.hold=0;this.last=0;this.closed=0;this.passedAt=0;this.hint=hint;this.eyesOpen=false}
  get prompt(){return this.hint||({center:'Look straight ahead with both eyes open',blink:'Blink once, then open your eyes',reopen:'Open both eyes and keep looking at the camera',passed:this.mode==='register'?'Follow the selected pose':'Blink complete. Keep your eyes open and hold still'}[this.step])}
  observe(o:FaceObservation):boolean {
    if(!Number.isFinite(o.at)||o.at<=this.last)return false;
    if(o.count!==1||!o.centered||!Number.isFinite(o.yaw)||!Number.isFinite(o.trackingId)){this.reset(o.count>1?'Only one face should be visible':o.guidance||'Center your face in the frame');return false}
    if(this.identity!==undefined&&(this.identity!==o.trackingId||o.at-this.last>3500))this.reset('Keep the same face in view');
    this.identity=o.trackingId;this.last=o.at;
    if(this.mode==='register'){this.step='passed';this.passedAt=o.at;this.hint='';return true}
    const eyesValid=Number.isFinite(o.leftEye)&&Number.isFinite(o.rightEye)&&o.leftEye!>=0&&o.leftEye!<=1&&o.rightEye!>=0&&o.rightEye!<=1;
    if(!eyesValid||Math.abs(o.yaw)>18){this.reset('Keep both eyes visible and look at the camera');return false}
    if(!this.started)this.started=o.at;
    if(o.at-this.started>10000&&this.step!=='passed'){this.reset('Blink not detected. Look ahead and try again.');return false}
    const open=o.leftEye!>=.65&&o.rightEye!>=.65,closed=o.leftEye!<=.35&&o.rightEye!<=.35;
    this.eyesOpen=open;
    if(this.step==='center'){
      if(!open){this.hold=0;return false}
      if(!this.hold)this.hold=o.at;
      if(o.at-this.hold>=300){this.step='blink';this.hint=''}
    }else if(this.step==='blink'&&closed){this.closed=o.at;this.step='reopen';this.hint=''}
    else if(this.step==='reopen'){
      if(o.at-this.closed>1200){this.reset('Open your eyes, then blink naturally again');return false}
      if(open&&o.at-this.closed>=50){this.step='passed';this.passedAt=o.at;this.hint=''}
    }
    if(this.step==='passed'&&o.at-this.passedAt>8000){this.reset('Capture expired. Blink again to retry.');return false}
    if(this.step==='passed'){this.hint=open?'':'Keep both eyes open for the scan';return open}
    return false;
  }
  permits(trackingId:number|undefined,now:number){return this.step==='passed'&&(this.mode==='register'||this.eyesOpen)&&trackingId===this.identity&&now>=this.last&&now-this.last<=3500&&now-this.passedAt<=8000}
}

export function captureQuality(rgb:Uint8Array):boolean {
  if(rgb.length!==112*112*3)return false;
  let sum=0,square=0,count=0;
  for(let i=0;i<rgb.length;i+=12){const v=.299*rgb[i]+.587*rgb[i+1]+.114*rgb[i+2];sum+=v;square+=v*v;count++}
  const mean=sum/count;return mean>=35&&mean<=225&&square/count-mean*mean>=100;
}

export function consistentEmbedding(samples:Float32Array[],next:Float32Array):Float32Array|null {
  if(next.length!==192||Array.from(next).some(v=>!Number.isFinite(v)))throw new Error('Invalid face embedding.');
  const norm=Math.hypot(...next);if(norm<1e-6)throw new Error('Empty face embedding.');
  const unit=Float32Array.from(next,v=>v/norm);
  if(samples.some(s=>s.reduce((dot,v,i)=>dot+v*unit[i],0)<.9)){samples.length=0;throw new Error('Face capture changed. Keep the same face steady and retry.')}
  samples.push(unit);if(samples.length<3)return null;
  const average=Float32Array.from(unit,(_,i)=>samples.reduce((sum,s)=>sum+s[i],0)/samples.length);const length=Math.hypot(...average);
  return Float32Array.from(average,v=>v/length);
}
