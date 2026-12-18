import {Alert} from 'react-native';
// src/lib/offline/FaceSyncBridge.tsx
// Render once inside <AuthProvider> so sync knows who the user is.
import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../contexts/AuthContext";
import { startFaceSync } from "./faceSync";

export default function FaceSyncBridge() {
  const { user } = useAuth() as any;
  const queryClient = useQueryClient();
  const isStudent = !user?.role || user.role === "student"; // adjust to your role field
  const lastRejection = useRef('');

  useEffect(() => {
    lastRejection.current = '';
    if (!user?.id || !isStudent) return;
    let active = true;
    const stop = startFaceSync(user.id, (report) => {
      if (!active) return;
      void queryClient.invalidateQueries({ queryKey: ["student", "attendance", "history"] });
      void queryClient.invalidateQueries({ queryKey: ["student-attendance-records", user.id] });
      if(report.registrationRejected) {
        if (lastRejection.current !== report.registrationRejected) {
          lastRejection.current = report.registrationRejected;
          Alert.alert("Face registration needs review", report.registrationRejected);
        }
      } else if (report.ok && report.readiness?.ready) lastRejection.current = '';
    });
    return () => { active = false; stop(); };
  }, [user?.id, isStudent]);

  return null;
}
