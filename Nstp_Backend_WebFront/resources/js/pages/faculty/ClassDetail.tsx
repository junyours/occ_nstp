import {phtInput, phtInstant} from "../../utils/attendanceTime";
import {attendanceClassComponent, attendanceClassSection} from "../../utils/attendanceClass";
import ClassRecord from "../shared/ClassRecord";
// resources/js/pages/faculty/ClassDetail.tsx

import React, { useState, useRef, useEffect, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { facultyApi } from "../../services/api";
import RefreshButton from "../components/common/RefreshButton";
import LocationPicker from "../components/common/LocationPicker";
import toast from "react-hot-toast";
import { useReactToPrint } from "react-to-print";
import { useCreateAttendanceSession } from "../hooks/useAttendance";

interface ClassDetail {
    id: number;
    name: string;
    description: string;
    component_type: "cwts" | "rotc" | "lts" | "all";
    class_code?: string | null;
    school_year?: string | null;
    academic_year?: {          // ← add this
    id: number;
    academic_year: string;
    semester: string;
  } | null;
    status: "active" | "archived";
    students_count: number;
    teacher_id: number;
    teacher?: {
        id: number;
        first_name: string;
        last_name: string;
        email: string;
    };
    students: Array<{
        id: number;
        student_id: string;
        user: {
            first_name: string;
            last_name: string;
            email: string;
        };
        course: string;
        year_level: number;
        section: string;
    }>;
    created_at: string;
    updated_at: string;
}

interface AttendanceFormData {
    component: string;
    section: string;
    description: string;
    scheduled_start: string;
    scheduled_end: string;
    grace_period_minutes: number;
    require_location: boolean;
    latitude: number | null;
    longitude: number | null;
    geofence_radius: number;
}

const FacultyClassDetail: React.FC = () => {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const printRef = useRef<HTMLDivElement>(null);

    const [students, setStudents] = useState<any[]>([]);
    const [selectedSession, setSelectedSession] = useState<any>(null);

    // Tabs: Attendance (default) and Sessions; ?tab=sessions opens Sessions.
    const [tab, setTab] = useState<"attendance" | "sessions">(() =>
        new URLSearchParams(window.location.search).get("tab") === "sessions" ? "sessions" : "attendance",
    );
    const selectTab = (next: "attendance" | "sessions") => {
        setTab(next);
        const url = new URL(window.location.href);
        if (next === "sessions") url.searchParams.set("tab", "sessions");
        else url.searchParams.delete("tab");
        window.history.replaceState(null, "", url);
    };
    const [showNewSession, setShowNewSession] = useState(false);
    // A session opened from the Sessions tab (or just created), shown in Attendance.
    const [focus, setFocus] = useState<{ id: number; key: number } | null>(null);
    const openSession = (sessionId: number) => {
        setFocus({ id: sessionId, key: Date.now() });
        selectTab("attendance");
    };
    const queryClient = useQueryClient();

    // Pagination state
    const [studentsPage, setStudentsPage] = useState(1);
    const [studentsPerPage, setStudentsPerPage] = useState(10);
    const [sessionsPage, setSessionsPage] = useState(1);
    const [sessionsPerPage, setSessionsPerPage] = useState(5);

    useEffect(() => {
        setStudentsPage(1);
    }, [studentsPerPage]);
    useEffect(() => {
        setSessionsPage(1);
    }, [sessionsPerPage]);

    // Fetch data
    const {
        data: classData,
        isLoading,
        refetch,
        isFetching: isRefreshing,
    } = useQuery<ClassDetail>({
        queryKey: ["faculty", "class", id],
        queryFn: async () => {
            const result = await facultyApi.getClass(parseInt(id!));
            return result;
        },
        enabled: !!id,
        staleTime: 30000,
        refetchInterval:30000,
    });

    const { data: studentsData, refetch: refetchStudents } = useQuery({
        queryKey: ["faculty", "class", id, "students"],
        queryFn: async () => {
            const result = await facultyApi.getClassStudents(parseInt(id!));
            return result;
        },
        enabled: !!id,
        staleTime: 30000,
        refetchInterval:30000,
    });

    const { data: attendanceSessions = [], refetch: refetchSessions } =
        useQuery({
            queryKey: ["faculty", "class", id, "attendance-sessions"],
            queryFn: async () => {
                const result = await facultyApi.getAttendanceSessions();
                return result.filter((s: any) => s.class_id === parseInt(id!));
            },
            enabled: !!id,
            staleTime: 30000,
        refetchInterval:30000,
        });

    const createMut = useCreateAttendanceSession();

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [sessionError,setSessionError] = useState("");
    const [isGettingLocation, setIsGettingLocation] = useState(false);

    // Esc closes the New session form (not while it's saving).
    useEffect(() => {
        if (!showNewSession) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape" && !isSubmitting) setShowNewSession(false);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [showNewSession, isSubmitting]);

    const [sessionFormData, setSessionFormData] = useState<AttendanceFormData>({
        component: classData ? attendanceClassComponent(classData) : "",
        section: classData ? attendanceClassSection(classData) : "",
        description: "",
        scheduled_start: "",
        scheduled_end: "",
        grace_period_minutes: 15,
        require_location: false,
        latitude: null,
        longitude: null,
        geofence_radius: 100,
    });

    useEffect(() => {
        if (classData) {
            const sectionName = attendanceClassSection(classData);
            setSessionFormData((prev) => ({
                ...prev,
                component: attendanceClassComponent(classData, prev.component),
                section: sectionName || "",
                scheduled_start: phtInput(new Date(Date.now() + 15 * 60000).toISOString()),
                scheduled_end: phtInput(new Date(Date.now() + 60 * 60000).toISOString()),
            }));
        }
    }, [classData?.id, classData?.component_type, classData?.name]);

    useEffect(() => {
        if (studentsData) {
            setStudents(studentsData);
        } else if (classData?.students) {
            setStudents(classData.students);
        }
    }, [studentsData, classData]);

    // ============================================================
    // PRINT — Formal document
    // ============================================================
    const handlePrint = useReactToPrint({
        contentRef: printRef,
        documentTitle: `Class_List_${classData?.name?.replace(/\s+/g, "_") || "Class"}_${new Date().toISOString().slice(0, 10)}`,
    });

    const applyDurationPreset = (minutes: number) => {
        const start = sessionFormData.scheduled_start
            ? new Date(phtInstant(sessionFormData.scheduled_start))
            : new Date();
        if (isNaN(start.getTime())) {
            toast.error("Please set a valid start time first");
            return;
        }
        const end = new Date(start.getTime() + minutes * 60_000);
        const formatted = phtInput(end.toISOString());
        setSessionFormData((prev) => ({ ...prev, scheduled_end: formatted }));
        const label =
            minutes < 60
                ? `${minutes} min`
                : minutes % 60 === 0
                  ? `${minutes / 60} hr`
                  : `${Math.floor(minutes / 60)} hr ${minutes % 60} min`;
        toast.success(`End time set to +${label}`);
    };

    const handleSessionSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSubmitting) return;
        setSessionError("");
        if (!classData || classData.status !== "active" || Number(classData.id) !== Number(id)) {
            setSessionError("Select an active assigned class before scheduling attendance.");
            return;
        }
        const component = attendanceClassComponent(classData, sessionFormData.component);
        const section = attendanceClassSection(classData);
        if (!component || !section) {
            toast.error("Component and Section are required");
            return;
        }
        if (!sessionFormData.scheduled_start || !sessionFormData.scheduled_end) {setSessionError("Enter both time-in and time-out dates and times.");return;}
        const starts = phtInstant(sessionFormData.scheduled_start);
        const ends = phtInstant(sessionFormData.scheduled_end);
        if (Date.parse(ends) <= Date.parse(starts)) {setSessionError("Time-out must be later than time-in. For an overnight session, choose the next date for time-out.");return;}
        if (sessionFormData.require_location && (sessionFormData.latitude == null || sessionFormData.longitude == null)) {setSessionError("Confirm the attendance location on the map first.");return;}
        setIsSubmitting(true);
        try {
            const payload = { ...sessionFormData, class_id: Number(classData.id), component, section, scheduled_start: starts, scheduled_end: ends };
            const created: any = await createMut.mutateAsync(payload);
            toast.success("Attendance session scheduled.");
            setShowNewSession(false);
            refetchSessions();
            void queryClient.invalidateQueries({ queryKey: ["class-record"] });
            const newId = created?.id ?? created?.data?.id;
            if (newId) openSession(Number(newId));
            else selectTab("attendance");
        } catch (err: any) {
            const message = err.message || "Failed to schedule attendance session";
            setSessionError(message);
            toast.error(message);
        } finally {
            setIsSubmitting(false);
        }
    };

    const getComponentLabel = (type: string) => {
        const labels: Record<string, string> = {
            cwts: "CWTS",
            rotc: "ROTC",
            lts: "LTS",
            all: "All Components",
        };
        return labels[type] || type;
    };

    const getComponentColor = (type: string) => {
        const colors: Record<string, string> = {
            cwts: "bg-blue-100 text-blue-800",
            rotc: "bg-red-100 text-red-800",
            lts: "bg-emerald-100 text-emerald-800",
            all: "bg-purple-100 text-purple-800",
        };
        return colors[type] || "bg-slate-100 text-slate-800";
    };

    const getStatusBadge = (status: string) =>
        status === "active" ? "badge-success" : "badge-secondary";

    const teacherName = classData?.teacher
        ? `${classData.teacher.first_name} ${classData.teacher.last_name}`
        : null;
    const teacherEmail = classData?.teacher?.email || null;

    const studentList =
        students.length > 0 ? students : classData?.students || [];
    const studentCount = classData?.students_count || studentList.length || 0;

    // ----- Pagination: students -----
    const studentsPagination = useMemo(() => {
        const total = studentList.length;
        const lastPage = Math.max(1, Math.ceil(total / studentsPerPage));
        const safePage = Math.min(studentsPage, lastPage);
        const start = (safePage - 1) * studentsPerPage;
        const end = start + studentsPerPage;
        const data = studentList.slice(start, end);
        return {
            total,
            lastPage,
            currentPage: safePage,
            perPage: studentsPerPage,
            from: total === 0 ? 0 : start + 1,
            to: total === 0 ? 0 : Math.min(end, total),
            data,
        };
    }, [studentList, studentsPage, studentsPerPage]);

    useEffect(() => {
        if (studentsPagination.currentPage !== studentsPage) {
            setStudentsPage(studentsPagination.currentPage);
        }
    }, [studentsPagination.currentPage, studentsPage]);

    const goToStudentsPage = (p: number) => {
        if (p >= 1 && p <= studentsPagination.lastPage) setStudentsPage(p);
    };

    // ----- Pagination: sessions -----
    const sessionsPagination = useMemo(() => {
        const total = attendanceSessions.length;
        const lastPage = Math.max(1, Math.ceil(total / sessionsPerPage));
        const safePage = Math.min(sessionsPage, lastPage);
        const start = (safePage - 1) * sessionsPerPage;
        const end = start + sessionsPerPage;
        const data = attendanceSessions.slice(start, end);
        return {
            total,
            lastPage,
            currentPage: safePage,
            perPage: sessionsPerPage,
            from: total === 0 ? 0 : start + 1,
            to: total === 0 ? 0 : Math.min(end, total),
            data,
        };
    }, [attendanceSessions, sessionsPage, sessionsPerPage]);

    useEffect(() => {
        if (sessionsPagination.currentPage !== sessionsPage) {
            setSessionsPage(sessionsPagination.currentPage);
        }
    }, [sessionsPagination.currentPage, sessionsPage]);

    const goToSessionsPage = (p: number) => {
        if (p >= 1 && p <= sessionsPagination.lastPage) setSessionsPage(p);
    };

    // ============================================================
    // Helpers for print document
    // ============================================================
    const currentUser = useMemo(() => {
        try {
            return JSON.parse(localStorage.getItem("user") || "{}");
        } catch {
            return {};
        }
    }, []);

    const maleCount = studentList.filter(
        (s: any) => (s.gender || "").toLowerCase() === "male",
    ).length;
    const femaleCount = studentList.filter(
        (s: any) => (s.gender || "").toLowerCase() === "female",
    ).length;

    const printedOn = new Date().toLocaleString("en-US", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });

    const docReference = `NSTP-CL-${classData?.class_code || "XXXX"}-${new Date()
        .toISOString()
        .slice(0, 10)
        .replace(/-/g, "")}`;

    // ============================================================
    // RENDER
    // ============================================================
    if (isLoading) {
        return (
            <div className="flex items-center justify-center py-16">
                <div className="spinner" />
                <span className="ml-3 text-slate-500">
                    Loading class details...
                </span>
            </div>
        );
    }

    if (!classData) {
        return (
            <div className="text-center py-12">
                <i className="fas fa-exclamation-circle text-4xl text-red-400 block mb-3" />
                <p className="text-slate-500">Class not found</p>
                <button
                    className="btn btn-primary mt-4"
                    onClick={() => navigate("/faculty/classes")}
                >
                    <i className="fas fa-arrow-left" /> Back to Classes
                </button>
            </div>
        );
    }

    return (
        <div className="space-y-5">
            {/* HEADER: the class at a glance, and what you can do */}
            <div className="flex flex-col lg:flex-row justify-between items-start gap-3 no-print">
                <div className="flex items-start gap-3 min-w-0">
                    <button
                        className="btn btn-secondary btn-sm mt-1"
                        onClick={() => navigate("/faculty/classes")}
                    >
                        <i className="fas fa-arrow-left" /> Back
                    </button>
                    <div className="min-w-0">
                        <h2 className="text-2xl font-bold text-navy-900">
                            {classData.name}
                        </h2>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
                            <span className={`badge ${getComponentColor(classData.component_type)}`}>
                                {getComponentLabel(classData.component_type)}
                            </span>
                            <span>
                                <i className="fas fa-users text-slate-400 mr-1" aria-hidden="true" />
                                {studentCount} students
                            </span>
                            {classData.class_code && (
                                <span className="font-mono text-gold-700">{classData.class_code}</span>
                            )}
                            <span className={`badge ${getStatusBadge(classData.status)}`}>
                                {classData.status === "active" ? "Active" : "Archived"}
                            </span>
                        </div>
                        {classData.description && (
                            <p className="mt-1 text-xs text-slate-500">{classData.description}</p>
                        )}
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    <button
                        className="btn btn-primary btn-sm inline-flex items-center gap-1.5"
                        onClick={() => setShowNewSession(true)}
                    >
                        <i className="fas fa-plus" />
                        <span>New session</span>
                    </button>
                    <button
                        className="btn btn-secondary btn-sm inline-flex items-center gap-1.5"
                        onClick={() => navigate(`/faculty/classes/${classData.id}/materials`)}
                        title="View and manage learning materials for this class"
                    >
                        <i className="fas fa-folder-open" />
                        <span>Materials</span>
                    </button>
                    <button
                        className="btn btn-secondary btn-sm inline-flex items-center gap-1.5"
                        onClick={handlePrint}
                    >
                        <i className="fas fa-print" />
                        <span>Print class list</span>
                    </button>
                    <RefreshButton
                        onRefresh={() => {
                            refetch();
                            refetchStudents();
                            refetchSessions();
                            void queryClient.invalidateQueries({ queryKey: ["class-record"] });
                        }}
                        isLoading={isRefreshing}
                        label=""
                        className="btn-sm"
                    />
                </div>
            </div>

            {/* TABS: Attendance (taking and correcting it) and Sessions (scheduling) */}
            <div className="border-b border-slate-200 no-print" role="tablist" aria-label="Class sections">
                <div className="flex gap-6">
                    {([
                        ["attendance", "Attendance", "fa-user-check"],
                        ["sessions", `Sessions (${attendanceSessions.length})`, "fa-calendar-check"],
                    ] as const).map(([key, label, icon]) => (
                        <button
                            key={key}
                            type="button"
                            role="tab"
                            aria-selected={tab === key}
                            onClick={() => selectTab(key)}
                            className={`relative pb-3 pt-1 text-sm font-medium inline-flex items-center gap-2 ${
                                tab === key ? "text-navy-900" : "text-slate-500 hover:text-navy-700"
                            }`}
                        >
                            <i className={`fas ${icon} text-xs`} aria-hidden="true" />
                            {label}
                            {tab === key && (
                                <span className="absolute -bottom-px left-0 right-0 h-0.5 bg-gold-500 rounded-full" />
                            )}
                        </button>
                    ))}
                </div>
            </div>


            {/* ============================================================ */}
            {/* PRINT DOCUMENT (hidden on screen) */}
            {/* ============================================================ */}
            <div style={{ display: "none" }}>
                <div ref={printRef}>
                    <style>
                        {`
              @media print {
                @page {
                  size: A4 portrait;
                  margin: 15mm 15mm 20mm 15mm;
                }
                body {
                  font-family: 'Times New Roman', Times, serif;
                  color: #000;
                  font-size: 11pt;
                  line-height: 1.35;
                }
                .doc-page {
                  padding: 0;
                }
                .doc-header {
                  text-align: center;
                  border-bottom: 3px double #000;
                  padding-bottom: 10px;
                  margin-bottom: 14px;
                }
                .doc-logo {
                  width: 70px;
                  height: 70px;
                  object-fit: contain;
                  display: block;
                  margin: 0 auto 6px;
                }
                .doc-school {
                  font-size: 11pt;
                  letter-spacing: 2px;
                  text-transform: uppercase;
                  margin: 0;
                  font-weight: normal;
                }
                .doc-office {
                  font-size: 15pt;
                  font-weight: bold;
                  text-transform: uppercase;
                  letter-spacing: 1px;
                  margin: 2px 0 0;
                }
                .doc-subtitle {
                  font-size: 10pt;
                  text-transform: uppercase;
                  letter-spacing: 3px;
                  margin: 4px 0 0;
                  color: #333;
                }
                .doc-title {
                  text-align: center;
                  margin: 14px 0 12px;
                  font-size: 16pt;
                  font-weight: bold;
                  letter-spacing: 2px;
                  text-transform: uppercase;
                  text-decoration: underline;
                }
                .doc-meta {
                  display: flex;
                  justify-content: space-between;
                  font-size: 10pt;
                  margin-bottom: 12px;
                }
                .doc-meta-left,
                .doc-meta-right {
                  width: 48%;
                }
                .doc-meta-row {
                  display: flex;
                  gap: 6px;
                  padding: 1.5px 0;
                }
                .doc-meta-label {
                  font-weight: bold;
                  min-width: 110px;
                }
                .doc-meta-value {
                  border-bottom: 1px dotted #555;
                  flex: 1;
                  padding-left: 4px;
                }
                .doc-summary {
                  display: flex;
                  gap: 10px;
                  margin: 10px 0 12px;
                  font-size: 10pt;
                }
                .doc-summary-box {
                  flex: 1;
                  border: 1px solid #000;
                  padding: 6px 10px;
                  text-align: center;
                }
                .doc-summary-box strong {
                  display: block;
                  font-size: 14pt;
                  margin-top: 2px;
                }
                table.doc-table {
                  width: 100%;
                  border-collapse: collapse;
                  font-size: 10pt;
                  margin-top: 6px;
                }
                table.doc-table th,
                table.doc-table td {
                  border: 1px solid #000;
                  padding: 4px 6px;
                  text-align: left;
                }
                table.doc-table th {
                  background-color: #eaeaea;
                  text-transform: uppercase;
                  font-size: 9pt;
                  letter-spacing: 0.5px;
                  text-align: center;
                }
                table.doc-table td.center {
                  text-align: center;
                }
                table.doc-table tbody tr:nth-child(even) td {
                  background-color: #f9f9f9;
                }
                .doc-signatures {
                  margin-top: 40px;
                  display: flex;
                  justify-content: space-between;
                  page-break-inside: avoid;
                }
                .doc-sign-block {
                  width: 45%;
                  text-align: center;
                  font-size: 10pt;
                }
                .doc-sign-space {
                  height: 50px;
                }
                .doc-sign-name {
                  font-weight: bold;
                  text-transform: uppercase;
                  border-top: 1px solid #000;
                  padding-top: 4px;
                }
                .doc-sign-title {
                  font-size: 9pt;
                  font-style: italic;
                }
                .doc-footer {
                  margin-top: 30px;
                  border-top: 1px solid #000;
                  padding-top: 6px;
                  display: flex;
                  justify-content: space-between;
                  font-size: 8.5pt;
                  font-style: italic;
                  color: #333;
                }
                .doc-footer-ref {
                  font-family: 'Courier New', monospace;
                  letter-spacing: 0.5px;
                }
              }
            `}
                    </style>

                    <div className="doc-page">
                        {/* DOCUMENT HEADER */}
                        <div className="doc-header">
                            <img
                                src="/images/nstpLogo.png"
                                alt="NSTP Logo"
                                className="doc-logo"
                            />
                            <p className="doc-school">Opol Community College</p>
                            <p className="doc-office">
                                National Service Training Program
                            </p>
                            <p className="doc-subtitle">
                                Office of the NSTP Coordinator
                            </p>
                        </div>

                        {/* DOCUMENT TITLE */}
                        <div className="doc-title">Official Class List</div>

                        {/* META BLOCK */}
                        <div className="doc-meta">
                            <div className="doc-meta-left">
                                <div className="doc-meta-row">
                                    <span className="doc-meta-label">
                                        Class / Section:
                                    </span>
                                    <span className="doc-meta-value">
                                        {classData.name}
                                    </span>
                                </div>
                                <div className="doc-meta-row">
                                    <span className="doc-meta-label">
                                        Class Code:
                                    </span>
                                    <span className="doc-meta-value">
                                        {classData.class_code || "—"}
                                    </span>
                                </div>
                                <div className="doc-meta-row">
                                    <span className="doc-meta-label">
                                        School Year:
                                    </span>
                                    <span className="doc-meta-value">
                                        {classData.school_year ||
                                            classData.academic_year
                                                ?.academic_year ||
                                            "—"}
                                    </span>
                                </div>
                                <div className="doc-meta-row">
                                    <span className="doc-meta-label">
                                        Component:
                                    </span>
                                    <span className="doc-meta-value">
                                        {getComponentLabel(
                                            classData.component_type,
                                        )}
                                    </span>
                                </div>
                            </div>
                            <div className="doc-meta-right">
                                <div className="doc-meta-row">
                                    <span className="doc-meta-label">
                                        Instructor:
                                    </span>
                                    <span className="doc-meta-value">
                                        {teacherName || "Unassigned"}
                                    </span>
                                </div>
                                <div className="doc-meta-row">
                                    <span className="doc-meta-label">
                                        Instructor Email:
                                    </span>
                                    <span className="doc-meta-value">
                                        {teacherEmail || "—"}
                                    </span>
                                </div>
                                <div className="doc-meta-row">
                                    <span className="doc-meta-label">
                                        Date Printed:
                                    </span>
                                    <span className="doc-meta-value">
                                        {printedOn}
                                    </span>
                                </div>
                                <div className="doc-meta-row">
                                    <span className="doc-meta-label">
                                        Printed By:
                                    </span>
                                    <span className="doc-meta-value">
                                        {currentUser.first_name &&
                                        currentUser.last_name
                                            ? `${currentUser.first_name} ${currentUser.last_name}`
                                            : currentUser.name || "Faculty"}
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* SUMMARY BLOCK */}
                        <div className="doc-summary">
                            <div className="doc-summary-box">
                                Total Students
                                <strong>{studentCount}</strong>
                            </div>
                            <div className="doc-summary-box">
                                Male
                                <strong>{maleCount}</strong>
                            </div>
                            <div className="doc-summary-box">
                                Female
                                <strong>{femaleCount}</strong>
                            </div>
                            <div className="doc-summary-box">
                                Class Status
                                <strong>
                                    {classData.status.toUpperCase()}
                                </strong>
                            </div>
                        </div>

                        {/* STUDENT ROSTER */}
                        <table className="doc-table">
                            <thead>
                                <tr>
                                    <th style={{ width: "6%" }}>No.</th>
                                    <th style={{ width: "18%" }}>Student ID</th>
                                    <th style={{ width: "36%" }}>Full Name</th>
                                    <th style={{ width: "14%" }}>Course</th>
                                    <th style={{ width: "10%" }}>Year</th>
                                    <th style={{ width: "16%" }}>Section</th>
                                </tr>
                            </thead>
                            <tbody>
                                {studentList.length === 0 ? (
                                    <tr>
                                        <td colSpan={6} className="center">
                                            No students enrolled in this class.
                                        </td>
                                    </tr>
                                ) : (
                                    studentList.map((student, index) => {
                                        const fullName = `${student.user?.last_name ?? ""}, ${
                                            student.user?.first_name ?? ""
                                        }${student.user?.middle_name ? ` ${student.user.middle_name.charAt(0)}.` : ""}`;
                                        return (
                                            <tr key={student.id || index}>
                                                <td className="center">
                                                    {index + 1}
                                                </td>
                                                <td className="center">
                                                    {student.student_id || "—"}
                                                </td>
                                                <td>
                                                    {fullName.toUpperCase()}
                                                </td>
                                                <td className="center">
                                                    {student.course?.toUpperCase() ||
                                                        "—"}
                                                </td>
                                                <td className="center">
                                                    {student.year_level || "—"}
                                                </td>
                                                <td className="center">
                                                    {student.section?.toUpperCase() ||
                                                        "—"}
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>

                        {/* SIGNATURE BLOCKS */}
                        <div className="doc-signatures">
                            <div className="doc-sign-block">
                                <p>Prepared by:</p>
                                <div className="doc-sign-space" />
                                <div className="doc-sign-name">
                                    {teacherName?.toUpperCase() ||
                                        "________________"}
                                </div>
                                <div className="doc-sign-title">
                                    NSTP Instructor
                                </div>
                            </div>
                            <div className="doc-sign-block">
                                <p>Noted by:</p>
                                <div className="doc-sign-space" />
                                <div className="doc-sign-name">
                                    ________________
                                </div>
                                <div className="doc-sign-title">
                                    NSTP Coordinator
                                </div>
                            </div>
                        </div>

                        {/* FOOTER */}
                        <div className="doc-footer">
                            <span className="doc-footer-ref">
                                Ref: {docReference}
                            </span>
                            <span>
                                Generated from NSTP Management System — this
                                document is not valid without the official seal.
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* ATTENDANCE TAB: pick a session, then the roster with manual attendance */}
            {tab === "attendance" && (
                <ClassRecord
                    classId={Number(id)}
                    embedded
                    focusSessionId={focus?.id ?? null}
                    focusKey={focus?.key ?? 0}
                />
            )}

            {/* SESSIONS TAB */}
            {tab === "sessions" && (
            <div className="space-y-4">
                <div className="flex flex-wrap justify-between items-center gap-3">
                    <h3 className="font-semibold text-navy-900">
                        <i className="fas fa-calendar-check text-gold-500 mr-2" />
                        Attendance Sessions ({attendanceSessions.length})
                    </h3>
                    <div className="flex items-center gap-2">
                        {attendanceSessions.length > 0 && (
                            <select
                                className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white text-sm"
                                value={sessionsPerPage}
                                onChange={(e) =>
                                    setSessionsPerPage(Number(e.target.value))
                                }
                            >
                                <option value={5}>5 per page</option>
                                <option value={10}>10 per page</option>
                                <option value={25}>25 per page</option>
                                <option value={50}>50 per page</option>
                            </select>
                        )}
                        <button
                            className="btn btn-primary btn-sm inline-flex items-center gap-1.5"
                            onClick={() => setShowNewSession(true)}
                        >
                            <i className="fas fa-plus" />
                            <span>New session</span>
                        </button>
                    </div>
                </div>

                {attendanceSessions.length > 0 ? (
                    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="data-table min-w-full">
                                <thead>
                                    <tr>
                                        <th>#</th>
                                        <th>Session</th>
                                        <th>Date</th>
                                        <th>Time-in starts (PHT)</th>
                                        <th>Time-out opens (PHT)</th>
                                        <th>Component</th>
                                        <th>Status</th>
                                        <th className="text-center">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {sessionsPagination.data.map(
                                        (session: any, index: number) => (
                                            <tr
                                                key={session.id}
                                                className="hover:bg-slate-50"
                                            >
                                                <td className="text-center text-slate-400 text-xs">
                                                    {sessionsPagination.from +
                                                        index}
                                                </td>
                                                <td className="font-mono font-bold text-navy-900">
                                                    Session #{session.id}
                                                </td>
                                                <td>
                                                    {session.scheduled_start
                                                        ? new Date(
                                                              session.scheduled_start,
                                                          ).toLocaleDateString()
                                                        : "Instant"}
                                                </td>
                                                <td>
                                                    {session.scheduled_start
                                                        ? new Date(
                                                              session.scheduled_start,
                                                          ).toLocaleTimeString(
                                                              [],
                                                              {
                                                                  hour: "2-digit",
                                                                  minute: "2-digit",
                                                              },
                                                          )
                                                        : "N/A"}
                                                </td>
                                                <td>
                                                    {session.scheduled_end
                                                        ? new Date(
                                                              session.scheduled_end,
                                                          ).toLocaleTimeString(
                                                              [],
                                                              {
                                                                  hour: "2-digit",
                                                                  minute: "2-digit",
                                                              },
                                                          )
                                                        : "N/A"}
                                                </td>
                                                <td>
                                                    <span className="badge bg-blue-100 text-blue-800">
                                                        {session.component?.toUpperCase() ||
                                                            "N/A"}
                                                    </span>
                                                </td>
                                                <td>
                                                    <span
                                                        className={`badge ${
                                                            session.status ===
                                                            "active"
                                                                ? "badge-success"
                                                                : "badge-secondary"
                                                        }`}
                                                    >
                                                        {session.status === "closed" ? "Inactive" : session.status}
                                                    </span>
                                                </td>
                                                <td className="text-center">
                                                    <button
                                                        className="btn btn-sm btn-secondary inline-flex items-center gap-1.5"
                                                        onClick={() =>
                                                            openSession(session.id)
                                                        }
                                                    >
                                                        <span>Open</span>
                                                        <i className="fas fa-arrow-right" />
                                                    </button>
                                                </td>
                                            </tr>
                                        ),
                                    )}
                                </tbody>
                            </table>
                        </div>

                        {sessionsPagination.total > 0 && (
                            <div className="flex flex-col sm:flex-row justify-between items-center gap-3 px-4 py-3 border-t border-slate-200 bg-slate-50">
                                <span className="text-sm text-slate-500">
                                    Showing {sessionsPagination.from} –{" "}
                                    {sessionsPagination.to} of{" "}
                                    {sessionsPagination.total} sessions
                                </span>
                                <div className="flex items-center gap-2">
                                    <button
                                        className="btn btn-secondary btn-sm inline-flex items-center gap-1.5"
                                        onClick={() =>
                                            goToSessionsPage(
                                                sessionsPagination.currentPage -
                                                    1,
                                            )
                                        }
                                        disabled={
                                            sessionsPagination.currentPage <= 1
                                        }
                                    >
                                        <i className="fas fa-chevron-left" />
                                        <span>Previous</span>
                                    </button>
                                    <span className="text-sm font-medium text-navy-900 px-3">
                                        Page {sessionsPagination.currentPage} of{" "}
                                        {sessionsPagination.lastPage}
                                    </span>
                                    <button
                                        className="btn btn-secondary btn-sm inline-flex items-center gap-1.5"
                                        onClick={() =>
                                            goToSessionsPage(
                                                sessionsPagination.currentPage +
                                                    1,
                                            )
                                        }
                                        disabled={
                                            sessionsPagination.currentPage >=
                                            sessionsPagination.lastPage
                                        }
                                    >
                                        <span>Next</span>
                                        <i className="fas fa-chevron-right" />
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="text-center py-8 text-slate-500 bg-white rounded-xl border border-slate-200">
                        <i className="fas fa-calendar-times text-3xl text-slate-300 block mb-2" />
                        <p>No attendance sessions scheduled yet</p>
                        <p className="text-sm text-slate-400 mt-1">
                            Use “New session” to schedule one
                        </p>
                    </div>
                )}

            </div>
            )}

            {/* NEW SESSION (modal) */}
            {showNewSession && (
                <div
                    className="modal-overlay p-4"
                    onMouseDown={(e) => e.target === e.currentTarget && !isSubmitting && setShowNewSession(false)}
                >
                    <section role="dialog" aria-modal="true" aria-label="Schedule attendance session" className="modal relative">
                        <button
                            type="button"
                            className="modal-close absolute right-4 top-2 z-10"
                            aria-label="Close"
                            onClick={() => setShowNewSession(false)}
                            disabled={isSubmitting}
                        >
                            ×
                        </button>
                <div className="p-6">
                    <div className="flex items-start gap-3 mb-4">
                        <div className="w-10 h-10 rounded-lg bg-gold-100 flex items-center justify-center text-gold-600 flex-shrink-0">
                            <i className="fas fa-calendar-plus text-lg" />
                        </div>
                        <div>
                            <p className="font-medium text-navy-900">
                                Schedule Attendance Session
                            </p>
                            <p className="text-sm text-slate-500">
                                Create a new attendance session for{" "}
                                {classData.name}
                            </p>
                        </div>
                    </div>

                    <form onSubmit={handleSessionSubmit} className="space-y-4">
                        {sessionError && <div className="alert alert-danger" role="alert">{sessionError}</div>}
                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="label">
                                    Component{" "}
                                    <span className="text-red-500">*</span>
                                </label>
                                <select
                                    name="component"
                                    value={sessionFormData.component}
                                    onChange={(event) => setSessionFormData((previous) => ({ ...previous, component: event.target.value }))}
                                    disabled={classData.component_type !== "all"}
                                    className={`input ${classData.component_type === "all" ? "" : "bg-slate-50 cursor-not-allowed"}`}
                                >
                                    <option value="">Select Component</option>
                                    <option value="cwts">CWTS</option>
                                    <option value="rotc">ROTC</option>
                                    <option value="lts">LTS</option>
                                </select>
                            </div>
                            <div>
                                <label className="label">
                                    Section{" "}
                                    <span className="text-red-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    name="section"
                                    value={sessionFormData.section}
                                    readOnly
                                    className="input bg-slate-50 cursor-not-allowed"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="label">
                                    Start Date & Time{" "}
                                    <span className="text-red-500">*</span>
                                </label>
                                <input
                                    type="datetime-local"
                                    name="scheduled_start"
                                    value={sessionFormData.scheduled_start}
                                    onChange={(e) =>
                                        setSessionFormData({
                                            ...sessionFormData,
                                            scheduled_start: e.target.value,
                                        })
                                    }
                                    className="input"
                                    required
                                />
                            </div>
                            <div>
                                <label className="label">
                                    End Date & Time{" "}
                                    <span className="text-red-500">*</span>
                                </label>
                                <input
                                    type="datetime-local"
                                    name="scheduled_end"
                                    value={sessionFormData.scheduled_end}
                                    onChange={(e) =>
                                        setSessionFormData({
                                            ...sessionFormData,
                                            scheduled_end: e.target.value,
                                        })
                                    }
                                    className="input"
                                    required
                                />
                            </div>
                        </div>

                        <div>
                            <label className="label">
                                Quick Duration{" "}
                                <span className="text-xs text-slate-400 ml-2">
                                    (sets End time based on Start)
                                </span>
                            </label>
                            <div className="flex flex-wrap gap-2">
                                {[
                                    { label: "30 min", minutes: 30 },
                                    { label: "1 hr", minutes: 60 },
                                    { label: "1 hr 30 min", minutes: 90 },
                                    { label: "2 hrs", minutes: 120 },
                                    { label: "3 hrs", minutes: 180 },
                                    { label: "4 hrs (Half-day)", minutes: 240 },
                                ].map((preset) => (
                                    <button
                                        key={preset.minutes}
                                        type="button"
                                        className="px-3 py-1.5 rounded-full text-xs font-medium bg-slate-100 hover:bg-gold-100 hover:text-gold-700 text-slate-700 transition-colors border border-slate-200"
                                        onClick={() =>
                                            applyDurationPreset(preset.minutes)
                                        }
                                        disabled={isSubmitting}
                                    >
                                        <i className="fas fa-clock mr-1" />
                                        {preset.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div>
                            <label className="label">
                                Grace Period (minutes)
                            </label>
                            <input
                                type="number"
                                name="grace_period_minutes"
                                value={sessionFormData.grace_period_minutes}
                                onChange={(e) =>
                                    setSessionFormData({
                                        ...sessionFormData,
                                        grace_period_minutes:
                                            parseInt(e.target.value) || 15,
                                    })
                                }
                                min="0"
                                max="120"
                                className="input w-32"
                            />
                        </div>

                        <div className="flex items-center gap-3">
                            <input
                                type="checkbox"
                                id="require_location"
                                checked={sessionFormData.require_location}
                                onChange={(e) =>
                                    setSessionFormData({
                                        ...sessionFormData,
                                        require_location: e.target.checked,
                                    })
                                }
                                className="w-5 h-5 accent-gold-500"
                            />
                            <label
                                htmlFor="require_location"
                                className="font-semibold text-navy-700"
                            >
                                <i className="fas fa-map-pin text-gold-500 mr-2" />
                                Require Location for Attendance
                            </label>
                        </div>

                        {sessionFormData.require_location && (
                            <div className="p-3 bg-blue-50 rounded-lg border border-blue-200 space-y-3">
                                <LocationPicker
  latitude={sessionFormData.latitude}
  longitude={sessionFormData.longitude}
  onLocationSelect={(lat, lng) =>
    setSessionFormData({
      ...sessionFormData,
      latitude: lat,
      longitude: lng,
    })
  }
  venueName="Attendance Venue"
  radius={sessionFormData.geofence_radius}
  onRadiusChange={(r) =>
    setSessionFormData({ ...sessionFormData, geofence_radius: r })
  }
/>
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm w-full inline-flex items-center justify-center gap-2"
                                    disabled={isGettingLocation}
                                    onClick={() => {
                                        if (navigator.geolocation) {
                                            setIsGettingLocation(true);
                                            navigator.geolocation.getCurrentPosition(
                                                (pos) => {
                                                    setSessionFormData({
                                                        ...sessionFormData,
                                                        latitude:
                                                            pos.coords.latitude,
                                                        longitude:
                                                            pos.coords
                                                                .longitude,
                                                    });
                                                    toast.success(
                                                        "Location set to current position",
                                                    );
                                                    setIsGettingLocation(false);
                                                },
                                                () => {
                                                    toast.error(
                                                        "Unable to retrieve location",
                                                    );
                                                    setIsGettingLocation(false);
                                                },
                                                { enableHighAccuracy: true },
                                            );
                                        }
                                    }}
                                >
                                    <i
                                        className={`fas ${
                                            isGettingLocation
                                                ? "fa-spinner fa-spin"
                                                : "fa-location-dot"
                                        }`}
                                    />
                                    <span>
                                        {isGettingLocation
                                            ? "Getting location..."
                                            : "Use My Current Location"}
                                    </span>
                                </button>
                            </div>
                        )}

                        <div className="flex gap-3 pt-3 border-t border-slate-200">
                            <button
                                type="submit"
                                className="btn btn-primary flex-1 inline-flex items-center justify-center gap-2"
                                disabled={isSubmitting}
                            >
                                {isSubmitting ? (
                                    <>
                                        <i className="fas fa-spinner fa-spin" />
                                        <span>Scheduling...</span>
                                    </>
                                ) : (
                                    <>
                                        <i className="fas fa-calendar-check" />
                                        <span>Schedule Session</span>
                                    </>
                                )}
                            </button>
                        </div>
                    </form>
                </div>
                    </section>
                </div>
            )}
        </div>
    );
};

export default FacultyClassDetail;
