export const attendanceMarks = ['present', 'late', 'absent', 'excused'] as const;
export type AttendanceMark = typeof attendanceMarks[number];
export const attendanceStatuses = ['all', ...attendanceMarks, 'pending', 'not_recorded', 'rejected'] as const;
export type RecordStatus = typeof attendanceStatuses[number];
export const attendanceLabel = (value: string) => ({all:'All students', present:'Present', late:'Late', absent:'Absent', excused:'Excused', pending:'Pending review', not_recorded:'Unmarked', rejected:'Rejected'}[value] ?? value);
export interface RosterStudent {id:number; student_id:string; course?:string; section?:string; user?:{first_name?:string;last_name?:string;middle_name?:string}}
export interface RecordLog {id:number;student_id:number;attendance_mark?:string;status?:string;review_status?:string;check_in_at?:string|null;check_out_at?:string|null;time_in_received_at?:string|null;time_out_received_at?:string|null;credited_hours?:number|string|null}
export function studentName(student:RosterStudent){const given=[student.user?.first_name,student.user?.middle_name].filter(Boolean).join(' ');return [student.user?.last_name,given].filter(Boolean).join(', ');}
export function classRecordRows(students:RosterStudent[], logs:RecordLog[]){
  const byStudent = new Map<number,RecordLog>();
  for(const log of logs){const previous=byStudent.get(Number(log.student_id));if(!previous||Number(log.id)>Number(previous.id))byStudent.set(Number(log.student_id),log);}
  const unique = new Map(students.map(student=>[Number(student.id),student]));
  return [...unique.values()].map(student=>{
    const log=byStudent.get(Number(student.id)),raw=log?.attendance_mark||log?.status;
    const mark=attendanceMarks.includes(raw as AttendanceMark)?raw as AttendanceMark:undefined;
    const status:Exclude<RecordStatus,'all'>=!log?'not_recorded':log.review_status==='pending'||raw==='pending'?'pending':log.review_status==='rejected'?'rejected':mark??'not_recorded';
    return {student,log,mark,status};
  }).sort((a,b)=>studentName(a.student).localeCompare(studentName(b.student),undefined,{sensitivity:'base'})||a.student.student_id.localeCompare(b.student.student_id));
}
export function classRecordCounts(rows:ReturnType<typeof classRecordRows>){const counts=Object.fromEntries(attendanceStatuses.map(status=>[status,0])) as Record<RecordStatus,number>;counts.all=rows.length;for(const row of rows)counts[row.status]++;return counts;}
function normalizeSearch(value:string){return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[\u2010-\u2015\u2212]/g,'-').replace(/[,.]/g,' ').toLocaleLowerCase();}
export function filterClassRecordRows(rows:ReturnType<typeof classRecordRows>,search:string,status:RecordStatus){
  const words=normalizeSearch(search).trim().split(/\s+/).filter(Boolean);
  return rows.filter(row=>{const {student}=row;const text=normalizeSearch([student.student_id,student.user?.first_name,student.user?.middle_name,student.user?.last_name].filter(Boolean).join(' '));return (status==='all'||row.status===status)&&words.every(word=>text.includes(word));});
}
