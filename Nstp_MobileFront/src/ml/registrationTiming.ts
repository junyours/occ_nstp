export type RegistrationStage = 'model_ready' | 'capture_started' | 'pose_front' | 'pose_left' | 'pose_right' |
  'checking_connection' | 'uploading' | 'server_response' | 'saving_on_phone' | 'confirmed' |
  'pending_offline' | 'review_pending' | 'failed';

export interface RegistrationProgress {
  stage: RegistrationStage;
  elapsedMs: number;
  stageMs: number;
  serverMs?: number;
  resultCode?: string;
  notice?: string;
}

// Logs performance only: never include account names, IDs, tokens, images or vectors.
export function registrationTimer(onProgress?: (progress: RegistrationProgress) => void) {
  const started = Date.now();
  let previous = started;
  return (stage: RegistrationStage, detail: {serverMs?: number; resultCode?: string; notice?: string} = {}) => {
    const at = Date.now();
    const report: RegistrationProgress = {
      stage, elapsedMs: Math.max(0, at - started), stageMs: Math.max(0, at - previous),
      ...(Number.isFinite(detail.serverMs) ? {serverMs: detail.serverMs} : {}),
      ...(detail.resultCode && /^[A-Z0-9_]{1,80}$/.test(detail.resultCode) ? {resultCode: detail.resultCode} : {}),
    };
    previous = at;
    console.info('[face-registration-timing]', JSON.stringify(report));
    try { onProgress?.({...report, ...(detail.notice ? {notice: detail.notice} : {})}); } catch {}
  };
}
