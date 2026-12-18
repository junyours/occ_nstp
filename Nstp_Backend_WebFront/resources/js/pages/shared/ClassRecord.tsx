import SessionEditor from './SessionEditor';
import { phtTime } from '../../utils/attendanceTime';
import React, { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import ManualAttendanceModal from './ManualAttendanceModal';
import { classRecordRows, classRecordCounts, filterClassRecordRows, attendanceStatuses, attendanceLabel, type RecordStatus } from '../../utils/classRecordRows';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import DirectoryFilters from '../components/common/DirectoryFilters';
import { secureRequest } from '../../services/secureRequest';
import { getCurrentUserId } from '../../lib/token';

interface Props {
    classId?: number;
    /** Inside the class page: no title of its own (the page has it). */
    embedded?: boolean;
    /** Open this session (from the Sessions tab); a new focusKey reopens it. */
    focusSessionId?: number | null;
    focusKey?: number;
}

const pht = (value: string | null | undefined, options: Intl.DateTimeFormatOptions) =>
    value ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', ...options }).format(new Date(value)) : '—';

/** "Tue, Dec 2" and "2:49 PM – 3:34 PM" for a session card. */
const sessionDay = (s: any) => pht(s.scheduled_start || s.start_time, { weekday: 'short', month: 'short', day: 'numeric' });
const sessionHours = (s: any) =>
    `${pht(s.scheduled_start || s.start_time, { hour: 'numeric', minute: '2-digit' })} – ${pht(s.scheduled_end || s.end_time, { hour: 'numeric', minute: '2-digit' })}`;

export default function ClassRecord({ classId, embedded = false, focusSessionId = null, focusKey = 0 }: Props) {
    const [sessionPage, setSessionPage] = useState(1);
    const [focus, setFocus] = useState<number | null>(null);
    const [search, setSearch] = useState(''); const [statusFilter, setStatusFilter] = useState<RecordStatus>('all');
    const params = useParams(); const id = classId ?? Number(params.id);
    const [course, setCourse] = useState(''), [section, setSection] = useState(''), [session, setSession] = useState('');
    // The student whose manual attendance is open in the modal.
    const [editing, setEditing] = useState<ReturnType<typeof classRecordRows>[number] | null>(null);

    // Opening a session from elsewhere: load the page of sessions that holds it.
    useEffect(() => { if (focusSessionId) { setFocus(focusSessionId); setSession(String(focusSessionId)); } }, [focusSessionId, focusKey]);

    const page = focus ? `session_id=${focus}` : `session_page=${sessionPage}`;
    const query = useQuery({
        queryKey: ['class-record', getCurrentUserId(), id, course, section, page],
        enabled: !!id,
        queryFn: () => secureRequest(`/classes/${id}/record?course=${encodeURIComponent(course)}&section=${encodeURIComponent(section)}&${page}`),
        refetchInterval: 30000,
    });
    const data = query.data?.data;
    useEffect(() => { if (focus && data?.session_meta) { setSessionPage(data.session_meta.current_page); setFocus(null); } }, [focus, data]);

    const sessionId = Number(session || data?.sessions[0]?.id); const current = data?.sessions.find((s: any) => s.id === sessionId);
    const roster = current ? classRecordRows(data?.students ?? [], current.logs ?? []) : [];
    const counts = classRecordCounts(roster);
    const visibleRows = filterClassRecordRows(roster, search, statusFilter);
    // Course and section only when the students have them (SIS-OCC class lists don't send them).
    const hasCourses = course !== '' || section !== '' || (data?.students ?? []).some((s: any) => s.course || s.section);
    useEffect(() => { setEditing(null); }, [id, sessionId]);

    function csv() { const rows = [['Student ID', 'Name', 'Course', 'Section', 'Time in (PHT)', 'Time out (PHT)', 'Status', 'Review', 'Hours'], ...visibleRows.map(({ student: s, log: l, status }) => [s.student_id, `${s.user?.first_name ?? ''} ${s.user?.last_name ?? ''}`, s.course, s.section, phtTime(l?.check_in_at), phtTime(l?.check_out_at), attendanceLabel(status), l?.review_status ?? 'No submission', l?.review_status === 'approved' && l?.check_in_at && l?.check_out_at ? (l.credited_hours ?? 0) : 0])]; const content = rows.map(r => r.map((v: any) => '"' + String(v ?? '').replace(/^[=+@-]/, "'").replaceAll('"', '""') + '"').join(',')).join('\r\n'); const url = URL.createObjectURL(new Blob([content], { type: 'text/csv' })); const a = document.createElement('a'); a.href = url; a.download = `class-${id}-attendance.csv`; a.click(); URL.revokeObjectURL(url) }

    const lastPage = data?.session_meta?.last_page ?? 1;

    return <section className="space-y-4 bg-white p-5 rounded-xl border">
        {!embedded && <h2 className="text-xl font-bold">Class record · {data?.class.name ?? 'Loading…'}</h2>}
        {query.error && <p role="alert" className="alert alert-danger">{(query.error as Error).message} <button className="btn btn-sm" onClick={() => query.refetch()}>Retry</button></p>}
        {!data && !query.error && <p className="text-sm text-slate-500">Loading attendance…</p>}

        {data && <>
            {/* Sessions: pick one to see its roster (newest first) */}
            <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-navy-900">Session</h3>
                    {lastPage > 1 && <div className="flex items-center gap-1 text-xs">
                        <button type="button" className="btn btn-secondary btn-sm" disabled={sessionPage <= 1} onClick={() => { setSession(''); setSessionPage(p => p - 1) }}><i className="fas fa-chevron-left" aria-hidden="true" /> Newer</button>
                        <button type="button" className="btn btn-secondary btn-sm" disabled={sessionPage >= lastPage} onClick={() => { setSession(''); setSessionPage(p => p + 1) }}>Older <i className="fas fa-chevron-right" aria-hidden="true" /></button>
                    </div>}
                </div>
                {data.sessions.length === 0
                    ? <p className="text-sm text-slate-500">No attendance sessions yet. Use <strong>New session</strong> above to schedule one.</p>
                    : <div className="flex gap-2 overflow-x-auto pb-1" role="listbox" aria-label="Attendance sessions">
                        {data.sessions.map((s: any) => {
                            const selected = s.id === sessionId;
                            const recorded = new Set((s.logs ?? []).map((l: any) => Number(l.student_id))).size;
                            return <button key={s.id} type="button" role="option" aria-selected={selected} onClick={() => setSession(String(s.id))}
                                className={`shrink-0 min-w-[150px] text-left rounded-lg border px-3 py-2 transition-colors ${selected ? 'border-navy-600 bg-navy-50 ring-1 ring-navy-600' : 'border-slate-200 bg-white hover:border-slate-300'}`}>
                                <span className="block text-sm font-semibold text-navy-900">{sessionDay(s)}</span>
                                <span className="block text-xs text-slate-500">{sessionHours(s)}</span>
                                <span className="mt-1 flex items-center gap-1.5 text-xs">
                                    <span className={`inline-block w-2 h-2 rounded-full ${s.status === 'active' ? 'bg-emerald-500' : s.status === 'cancelled' ? 'bg-red-400' : 'bg-slate-300'}`} aria-hidden="true" />
                                    {s.status === 'closed' ? 'Closed' : s.status === 'active' ? 'Open' : s.status}
                                    <span className="text-slate-400">· {recorded} recorded</span>
                                </span>
                            </button>;
                        })}
                    </div>}
            </div>

            {current && <>
                <SessionEditor key={sessionId} session={current} onSaved={() => { void query.refetch() }} />

                <div className="flex flex-wrap items-end gap-3">
                    <label className="block text-sm font-medium flex-1 min-w-[220px]">Search student
                        <input type="search" className="input w-full" placeholder="Name or student ID" value={search} onChange={e => setSearch(e.target.value)} />
                    </label>
                    {hasCourses && <DirectoryFilters course={course} section={section} onCourse={setCourse} onSection={setSection} />}
                    <div className="flex gap-2">
                        <button className="btn btn-secondary" onClick={() => query.refetch()} title="Refresh"><i className="fas fa-arrows-rotate" aria-hidden="true" /><span className="sr-only">Refresh</span></button>
                        <button className="btn btn-secondary" onClick={csv}><i className="fas fa-file-csv mr-1" aria-hidden="true" />Export CSV</button>
                    </div>
                </div>

                <div className="flex gap-2 flex-wrap" role="group" aria-label="Attendance status filters">
                    {attendanceStatuses.filter(status => status === 'all' || status === statusFilter || counts[status] > 0).map(status =>
                        <button key={status} type="button" aria-pressed={statusFilter === status} className={`btn btn-sm ${statusFilter === status ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setStatusFilter(status)}>
                            {attendanceLabel(status)} · {counts[status]}
                        </button>)}
                </div>
                <p className="text-sm text-slate-600" role="status">{visibleRows.length} of {roster.length} students{query.isFetching ? ' · Updating…' : ''}</p>

                <div className="overflow-x-auto"><table className="w-full text-sm">
                    <thead><tr className="text-left text-slate-500"><th className="p-2">Student</th>{hasCourses && <th>Course / section</th>}<th>Time-in · PHT</th><th>Time-out · PHT</th><th>Status</th><th>Hours</th><th className="text-right p-2">Action</th></tr></thead>
                    <tbody>{visibleRows.map(({ student: s, log: l, mark, status }) => <tr key={s.id} className="border-b">
                        <td className="p-2">{s.user?.first_name} {s.user?.last_name}<div className="text-xs text-slate-500">{s.student_id}</div></td>
                        {hasCourses && <td>{[s.course, s.section].filter(Boolean).join(' / ') || '—'}</td>}
                        <td>{phtTime(l?.check_in_at)}{l?.time_in_received_at && <div className="text-xs text-slate-500">Received: {phtTime(l.time_in_received_at)}</div>}</td>
                        <td>{phtTime(l?.check_out_at)}{l?.time_out_received_at && <div className="text-xs text-slate-500">Received: {phtTime(l.time_out_received_at)}</div>}</td>
                        <td>{attendanceLabel(status)}{l && <div className="text-xs text-slate-500">{l.review_status === 'pending' ? 'Pending your review' : l.review_status}</div>}</td>
                        <td>{!l ? '0' : l.check_in_at && !l.check_out_at ? 'Waiting for time-out' : l.review_status !== 'approved' ? '0' : l.credited_hours ?? 0}</td>
                        <td className="p-2 text-right"><button type="button" className={`btn btn-sm whitespace-nowrap ${l ? 'btn-secondary' : 'btn-primary'}`} onClick={() => setEditing({ student: s, log: l, mark, status })}><i className={`fas ${l ? 'fa-pen' : 'fa-user-check'} mr-1`} aria-hidden="true" />{l ? 'Correct' : 'Manual attendance'}</button></td>
                    </tr>)}</tbody>
                </table></div>
                {visibleRows.length === 0 && <p className="text-sm text-slate-500">No students match these filters.</p>}
            </>}

            {editing && current && <ManualAttendanceModal session={current} student={editing.student} log={editing.log} status={editing.status} onClose={() => setEditing(null)} onSaved={msg => { setEditing(null); toast.success(`${msg} Audit history and credited hours updated.`); void query.refetch() }} />}
        </>}
    </section>
}
