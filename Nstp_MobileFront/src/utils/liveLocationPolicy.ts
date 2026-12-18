export interface MonitorFix {latitude:number;longitude:number;accuracy:number;timestamp:number}
export function shouldUploadFix(previous:MonitorFix|undefined,next:MonitorFix,now:number):boolean {
 if(!Number.isFinite(next.timestamp)||now-next.timestamp>30000||next.timestamp-now>2000||![next.latitude,next.longitude,next.accuracy].every(Number.isFinite)||Math.abs(next.latitude)>90||Math.abs(next.longitude)>180||next.accuracy<0||next.accuracy>25)return false;
 if(!previous)return true;
 const elapsed=next.timestamp-previous.timestamp;if(elapsed<10000)return false;
 const rad=(n:number)=>n*Math.PI/180;const dlat=rad(next.latitude-previous.latitude),dlng=rad(next.longitude-previous.longitude);const a=Math.sin(dlat/2)**2+Math.cos(rad(previous.latitude))*Math.cos(rad(next.latitude))*Math.sin(dlng/2)**2;const moved=6371000*2*Math.asin(Math.min(1,Math.sqrt(a)));
 return moved>=3||elapsed>=30000;
}
