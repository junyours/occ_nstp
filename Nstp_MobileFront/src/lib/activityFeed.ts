/** Activity visibility is enforced by the server, not the cached profile component. */
export function parseActivityFeed<T>(payload: unknown): T[] {
 const records=Array.isArray(payload)?payload:(payload as {data?:unknown}|null)?.data;
 if(!Array.isArray(records))throw new Error('ACTIVITY_RESPONSE_INVALID');
 return records as T[];
}
export function activityLoadMessage(error: unknown):string {
 const e=error as {response?:{status?:number};message?:string;code?:string}|null;
 const status=e?.response?.status;
 if(status===401)return 'Your session has expired. Please sign in again.';
 if(status===403)return 'This account cannot access student activities. Check that you are signed in with your student account.';
 if(status===404)return 'The activities service is unavailable. Ask your administrator to check the deployed mobile API.';
 if(status && status>=500)return 'The server could not load your activities. Please retry or contact your administrator.';
 if(e?.message==='ACTIVITY_RESPONSE_INVALID')return 'The server returned an unexpected response. Please retry or contact your administrator.';
 return 'Check your internet connection and try again. Your enrollment has not been changed.';
}
