import type {RegistrationRequest} from './registrationRequest';

type ReviewRecord=Pick<RegistrationRequest,'status'|'needs_reenrollment'|'reviewer'|'reviewed_at'>;
export interface RegistrationStatusInput {
  record:ReviewRecord|null;
  existing:boolean;
  needsOffice:boolean;
  templateReady:boolean;
  templatePresent?:boolean;
}

/** A downloaded cache and a faculty decision are separate facts. */
export function registrationStatus({record,existing,needsOffice,templateReady,templatePresent=false}:RegistrationStatusInput){
  const managed=!!record&&record.status!=='not_requested';
  const approved=record?.status==='approved';
  const legacyActive=record?.status==='not_requested'&&existing;
  const requiresNewScans=record?.needs_reenrollment===true;
  // A known pending/rejected/changes-requested record cannot inherit a previous
  // template's readiness or the old face-status flag. This does not delete it.
  const templateAllowed=(approved||legacyActive)&&!needsOffice&&!requiresNewScans;
  const ready=templateAllowed&&templateReady;
  const decisions={approved:'Approved',pending:'Pending',changes_requested:'Changes requested',rejected:'Rejected',not_requested:'Not submitted'};
  const decisionLabel=managed?decisions[record!.status]:legacyActive?'No combined review record':record?'Not submitted':'Refresh needed';
  const faceDataLabel=ready?'Ready':needsOffice||requiresNewScans||templatePresent||templateReady?'Refresh needed':'Not downloaded';
  const reviewerName=typeof record?.reviewer?.name==='string'?record.reviewer.name.trim():'';
  const reviewedAt=typeof record?.reviewed_at==='string'&&Number.isFinite(Date.parse(record.reviewed_at))?record.reviewed_at:null;
  return{approved,legacyActive,requiresNewScans,templateAllowed,ready,canDownload:templateAllowed&&!ready,decisionLabel,faceDataLabel,reviewerName,reviewedAt};
}
