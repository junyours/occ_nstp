import {EventEmitter} from 'events';
export const authEvents=new EventEmitter();
export const AUTH_SESSION_EVENT='auth-session-state';
export interface AuthSessionEvent {userId:string;token:string;kind:'expired'|'password_required'}
