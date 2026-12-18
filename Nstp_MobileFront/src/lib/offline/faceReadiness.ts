/** A locally captured registration is not an approved offline reference. */
export const MAX_OFFLINE_DAYS = 7;
export type FaceReadinessCode = 'READY' | 'REGISTRATION_PENDING' | 'REGISTRATION_REQUIRED' |
  'FACE_REVIEW_REQUIRED' | 'TEMPLATE_DOWNLOAD_FAILED' | 'OFFLINE_TEMPLATE_EXPIRED' | 'ACCOUNT_CHANGED';
export interface FaceReadiness { ready: boolean; code: FaceReadinessCode; message: string }
export function assessFaceTemplateReadiness(
  template: {source: string; confirmedAt: number} | null,
  now = Date.now(),
): FaceReadiness {
  if (!template) return {ready:false, code:'REGISTRATION_REQUIRED', message:'Connect online to register or download the face registered to this account.'};
  if (template.source !== 'server') return {ready:false, code:'REGISTRATION_PENDING', message:'Your scans are saved, but registration is pending. Connect online to finish registration before offline attendance.'};
  const age = now - template.confirmedAt;
  if (!Number.isFinite(now) || !Number.isFinite(age) || age < -120000 || age > MAX_OFFLINE_DAYS * 86400000)
    return {ready:false, code:'OFFLINE_TEMPLATE_EXPIRED', message:'Connect online and refresh the face saved for offline attendance.'};
  return {ready:true, code:'READY', message:'The confirmed face for this account is saved on this phone. Offline scans will be checked locally and queued for server verification.'};
}
