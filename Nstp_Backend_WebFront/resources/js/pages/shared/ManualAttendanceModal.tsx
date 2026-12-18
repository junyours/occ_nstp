// resources/js/pages/shared/ManualAttendanceModal.tsx
//
// Manual attendance / correction for ONE student, opened from their row in the
// class record. Same request and rules as before (POST
// /attendance/sessions/{id}/manual: a reason is required, credit only for an
// approved record with time-in and time-out inside the session).
import React, { useEffect, useRef, useState } from "react";
import { secureRequest } from "../../services/secureRequest";
import { phtInput, phtInstant, phtTime } from "../../utils/attendanceTime";
import { attendanceLabel, type RecordLog, type RosterStudent } from "../../utils/classRecordRows";

const MARKS = ["present", "late", "absent", "excused"] as const;
type Mark = (typeof MARKS)[number];

/** One-tap reasons; the field stays editable. */
const REASONS: Record<Mark, string[]> = {
  present: ["Phone or scanner problem", "Forgot to time in", "Forgot to time out"],
  late: ["Arrived late", "Phone or scanner problem"],
  absent: ["Did not attend", "Left without permission"],
  excused: ["Excused with letter", "Medical excuse", "Official school activity"],
};

interface Session {
  id: number;
  description?: string | null;
  component?: string | null;
  scheduled_start?: string | null;
  scheduled_end?: string | null;
  start_time?: string | null;
  end_time?: string | null;
}

interface Props {
  session: Session;
  student: RosterStudent;
  log?: RecordLog;
  status: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export default function ManualAttendanceModal({ session, student, log, status, onClose, onSaved }: Props) {
  const initialMark: Mark = (MARKS as readonly string[]).includes(status) ? (status as Mark) : "present";
  const [mark, setMark] = useState<Mark>(initialMark);
  const [timeIn, setTimeIn] = useState(phtInput(log?.check_in_at));
  const [timeOut, setTimeOut] = useState(phtInput(log?.check_out_at));
  const [review, setReview] = useState<"approved" | "rejected">("approved");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const reasonRef = useRef<HTMLTextAreaElement>(null);

  const name = [student.user?.first_name, student.user?.last_name].filter(Boolean).join(" ") || student.student_id;
  const sessionStart = session.scheduled_start || session.start_time || null;
  const sessionEnd = session.scheduled_end || session.end_time || null;
  const needsTimes = mark === "present" || mark === "late";

  // Escape closes (unless saving); focus the reason, the only field always needed.
  useEffect(() => {
    reasonRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !lock.current) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const chooseMark = (value: Mark) => {
    setMark(value);
    if (value === "absent" || value === "excused") {
      setTimeIn("");
      setTimeOut("");
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lock.current) return;
    if (needsTimes && !timeIn) {
      setError("Enter the time-in for a present or late mark.");
      return;
    }
    if (timeIn && timeOut && timeOut <= timeIn) {
      setError("Time-out must be after time-in.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await secureRequest(`/attendance/sessions/${session.id}/manual`, "POST", {
        student_id: student.id,
        status: mark,
        check_in_at: timeIn ? phtInstant(timeIn) : null,
        check_out_at: timeOut ? phtInstant(timeOut) : null,
        review_status: review,
        reason: reason.trim(),
      });
      onSaved(`${name}: ${attendanceLabel(mark)} saved.`);
    } catch (err: any) {
      setError(err.message || "Couldn’t save the attendance.");
      lock.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="modal-overlay p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <section role="dialog" aria-modal="true" aria-labelledby="manual-attendance-title" className="modal">
        <header className="modal-header">
          <div className="min-w-0">
            <h3 id="manual-attendance-title">{log ? "Correct attendance" : "Manual attendance"}</h3>
            <p className="text-sm text-slate-600 truncate">
              {name} · {student.student_id}
              {student.course || student.section ? ` · ${student.course ?? ""}${student.section ? ` / ${student.section}` : ""}` : ""}
            </p>
          </div>
          <button type="button" className="modal-close" aria-label="Close" onClick={onClose} disabled={busy}>
            ×
          </button>
        </header>

        <form onSubmit={save}>
          <div className="modal-body space-y-5">
            {/* The session and what's on record now */}
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-sm space-y-1">
              <p>
                <span className="text-slate-500">Session:</span> {session.description || session.component || `#${session.id}`}
                <span className="text-slate-500"> · {phtTime(sessionStart)} → {phtTime(sessionEnd)}</span>
              </p>
              <p>
                <span className="text-slate-500">On record:</span>{" "}
                {log
                  ? `${attendanceLabel(status)} · in ${phtTime(log.check_in_at)} · out ${phtTime(log.check_out_at)} · ${log.review_status ?? "pending"}`
                  : "Nothing yet"}
              </p>
            </div>

            <fieldset>
              <legend className="label mb-2">Mark</legend>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {MARKS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={mark === value}
                    onClick={() => chooseMark(value)}
                    className={`btn ${mark === value ? "btn-primary" : "btn-secondary"}`}
                  >
                    {attendanceLabel(value)}
                  </button>
                ))}
              </div>
            </fieldset>

            {needsTimes && (
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="form-group">
                  <span className="label">Time-in (PHT)</span>
                  <input type="datetime-local" className="input" value={timeIn} required onChange={(e) => setTimeIn(e.target.value)} />
                  {sessionStart && (
                    <button type="button" className="text-xs text-left text-navy-600 hover:underline" onClick={() => setTimeIn(phtInput(sessionStart))}>
                      Use session start
                    </button>
                  )}
                </label>
                <label className="form-group">
                  <span className="label">Time-out (PHT)</span>
                  <input type="datetime-local" className="input" value={timeOut} onChange={(e) => setTimeOut(e.target.value)} />
                  {sessionEnd && (
                    <button type="button" className="text-xs text-left text-navy-600 hover:underline" onClick={() => setTimeOut(phtInput(sessionEnd))}>
                      Use session end
                    </button>
                  )}
                </label>
              </div>
            )}

            <fieldset>
              <legend className="label mb-2">Decision</legend>
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2">
                  <input type="radio" name="review" checked={review === "approved"} onChange={() => setReview("approved")} />
                  Approve
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name="review" checked={review === "rejected"} onChange={() => setReview("rejected")} />
                  Reject (no credit)
                </label>
              </div>
            </fieldset>

            <label className="form-group">
              <span className="label">Reason</span>
              <textarea
                ref={reasonRef}
                className="input min-h-[72px]"
                minLength={3}
                maxLength={500}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Why this record is being added or changed"
              />
              <div className="flex flex-wrap gap-2 mt-1">
                {REASONS[mark].map((text) => (
                  <button key={text} type="button" className="btn btn-secondary btn-sm" onClick={() => setReason(text)}>
                    {text}
                  </button>
                ))}
              </div>
            </label>

            <p className="text-xs text-slate-500">
              Hours are credited only for an approved record with both time-in and time-out, within the scheduled session.
            </p>
            {error && (
              <p role="alert" className="alert alert-danger">
                {error}
              </p>
            )}
          </div>

          <footer className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "Saving…" : "Save attendance"}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}
