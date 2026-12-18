// resources/js/pages/auth/SisComplete.tsx
//
// Where "Continue with SIS-OCC" lands after SIS-OCC (the backend adds
// ?ticket=... or ?error=...&message=...).
// - Signing in: swaps the ticket for a session and opens the right home page.
// - Linking from the profile (?linked=1): already signed in; confirms and goes back.
// - Syncing classes (?sync=1): the sync already ran; shows what it did (?synced=1&classes=...).
import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { authApi } from "../../services/api";
import { sisSyncFromQuery, sisSyncMessage } from "../../utils/sisSync";
import NstpLogo from "../components/common/NstpLogo";

type Outcome =
  | { kind: "working" }
  | { kind: "failed"; title: string; message: string; backTo: string; backLabel: string };

/** The home page for a signed-in role (the same rules as the password sign-in). */
function homeFor(user: { role?: string; must_change_password?: boolean } | undefined): string {
  if (user?.must_change_password) return "/change-temporary-password";
  if (user?.role === "faculty") return "/faculty";
  if (user?.role === "admin" || user?.role === "super_admin") return "/admin";
  return "/login";
}

const SisComplete: React.FC = () => {
  const [outcome, setOutcome] = useState<Outcome>({ kind: "working" });
  const started = useRef(false); // a ticket works once; don't send it twice in development's double render

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const params = new URLSearchParams(window.location.search);
    const ticket = params.get("ticket");
    const error = params.get("error");
    const linking = params.get("linked") === "1";
    const syncing = params.get("sync") === "1";
    // The ticket is single-use; keep it out of history and screenshots.
    window.history.replaceState(null, "", window.location.pathname);

    if (syncing && !error && params.get("synced") === "1") {
      toast.success(sisSyncMessage(sisSyncFromQuery(params)), { duration: 6000 });
      window.location.assign("/faculty/classes");
      return;
    }

    if (error || !ticket) {
      setOutcome({
        kind: "failed",
        title: syncing ? "Couldn’t sync from SIS-OCC" : linking ? "SIS-OCC wasn’t linked" : "Couldn’t sign in with SIS-OCC",
        message: params.get("message") || "Nothing to finish here. Start again from the sign-in page.",
        backTo: syncing ? "/faculty/classes" : linking ? "/faculty/profile?tab=security" : "/login",
        backLabel: syncing ? "Back to my classes" : linking ? "Back to my profile" : "Back to sign in",
      });
      return;
    }

    if (linking) {
      toast.success("SIS-OCC is linked. You can now sign in with it.");
      window.location.assign("/faculty/profile?tab=security");
      return;
    }

    authApi
      .sisExchange(ticket)
      .then((data) => {
        toast.success("Signed in with SIS-OCC");
        window.location.assign(homeFor(data.user));
      })
      .catch((err: any) =>
        setOutcome({
          kind: "failed",
          title: "Couldn’t sign in with SIS-OCC",
          message: err?.message || "Please try again.",
          backTo: "/login",
          backLabel: "Back to sign in",
        }),
      );
  }, []);

  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 w-full max-w-md text-center">
        <div className="flex justify-center mb-5">
          <NstpLogo />
        </div>

        {outcome.kind === "working" ? (
          <div role="status" className="space-y-3">
            <span className="inline-block w-8 h-8 border-[3px] border-navy-200 border-t-navy-600 rounded-full animate-spin" />
            <p className="text-sm text-slate-600">Finishing with SIS-OCC…</p>
          </div>
        ) : (
          <div role="alert" className="space-y-4">
            <div className="w-12 h-12 mx-auto rounded-full bg-red-50 text-red-600 flex items-center justify-center">
              <i className="fas fa-circle-exclamation text-xl" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-navy-900">{outcome.title}</h1>
              <p className="text-sm text-slate-600 mt-1">{outcome.message}</p>
            </div>
            <Link to={outcome.backTo} className="btn btn-primary inline-flex">
              {outcome.backLabel}
            </Link>
          </div>
        )}
      </div>
    </main>
  );
};

export default SisComplete;
