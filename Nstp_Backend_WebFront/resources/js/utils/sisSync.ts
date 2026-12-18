// What a "Sync from SIS-OCC" did, in one sentence (the counts come from
// SisClassSync on the server: in the response, or in the return address).

export interface SisSyncSummary {
  classes: number;
  created: number;
  students: number;
  added: number;
  removed: number;
  accounts_created: number;
  archived: number;
  skipped: number;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function sisSyncMessage(s: Partial<SisSyncSummary> | undefined): string {
  const classes = Number(s?.classes ?? 0);
  if (classes === 0) {
    return "Synced from SIS-OCC: you have no NSTP classes there this semester.";
  }

  const parts = [`${plural(classes, "class", "classes")}, ${plural(Number(s?.students ?? 0), "student")}`];
  if (s?.added) parts.push(`${s.added} added`);
  if (s?.removed) parts.push(`${s.removed} removed`);
  if (s?.archived) parts.push(`${plural(Number(s.archived), "class", "classes")} archived`);
  if (s?.skipped) parts.push(`${s.skipped} couldn’t be matched`);

  return `Synced from SIS-OCC: ${parts.join(" · ")}.`;
}

/** The summary from the return address after SIS-OCC (?synced=1&classes=…). */
export function sisSyncFromQuery(params: URLSearchParams): SisSyncSummary {
  const n = (key: string) => Number(params.get(key) ?? 0) || 0;

  return {
    classes: n("classes"), created: n("created"), students: n("students"), added: n("added"),
    removed: n("removed"), accounts_created: n("accounts_created"), archived: n("archived"), skipped: n("skipped"),
  };
}
