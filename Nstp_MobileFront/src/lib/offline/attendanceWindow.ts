/** Same cutoff as AttendanceSession::inactiveAt: midnight PHT after the final session day. */
export function attendanceWindow(session:any,at:number){
  const starts=Date.parse(session.scheduled_start||session.start_time||'');
  const last=Date.parse(session.scheduled_end||session.end_time||session.scheduled_start||session.start_time||session.created_at||'');
  const deadline=Number.isFinite(last)?(Math.floor((last+8*3600000)/86400000)+1)*86400000-8*3600000:NaN;
  const cancelled=session.status==='cancelled';
  const expired=Number.isFinite(at)&&Number.isFinite(deadline)&&at>=deadline;
  return {cancelled,expired,deadline,available:!cancelled&&!expired&&Number.isFinite(at)&&Number.isFinite(starts)&&at>=starts&&Number.isFinite(deadline)};
}
