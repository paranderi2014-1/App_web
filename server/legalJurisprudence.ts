import { fetchOfficialSource } from "./legalConnectors.ts";
export interface JurisprudenceCandidate {
 chamber:string; agreementAndSentence:string; decisionDate:string; caseNumber?:string; ratio:string; officialUrl:string;
}
export interface VerifiedJurisprudenceRecord extends JurisprudenceCandidate {
 verificationStatus:"verified_official"|"no_comprobada";
 evidenceLevel:"full_html_text"|"unavailable";
 checkedAt:string;
 matchedIdentifiers:string[];
}
function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

function dateVariants(value: string): string[] {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return [value];
  const [, year, month, day] = match;
  const monthName = MONTHS[Number(month) - 1];
  return [
    value,
    `${day}/${month}/${year}`,
    `${Number(day)}/${Number(month)}/${year}`,
    ...(monthName ? [`${Number(day)} de ${monthName} de ${year}`] : []),
  ];
}

function isCsjJurisprudenceUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" &&
      (url.hostname === "csj.gov.py" || url.hostname.endsWith(".csj.gov.py")) &&
      url.pathname.toLowerCase().includes("jurisprudencia");
  } catch {
    return false;
  }
}

export async function verifyJurisprudenceRecord(
  candidate: JurisprudenceCandidate,
  fetcher: typeof fetchOfficialSource = fetchOfficialSource
): Promise<VerifiedJurisprudenceRecord> {
  const checkedAt = new Date().toISOString();
  const unavailable: VerifiedJurisprudenceRecord = {
    ...candidate,
    verificationStatus: "no_comprobada",
    evidenceLevel: "unavailable",
    checkedAt,
    matchedIdentifiers: [],
  };
  if (!isCsjJurisprudenceUrl(candidate.officialUrl)) return unavailable;

  const result = await fetcher(new URL(candidate.officialUrl).toString(), {
    sourceId: "csj_jurisprudencia",
    forceRefresh: true,
    timeoutMs: 6000,
  });
  if (!result.reachable || !result.fullText || !isCsjJurisprudenceUrl(result.finalUrl)) return unavailable;

  const evidence = ` ${normalize(`${result.title || ""} ${result.fullText}`)} `;
  const seen = new Set<string>();
  const identifiers = [
    [candidate.agreementAndSentence],
    dateVariants(candidate.decisionDate),
    ...(candidate.caseNumber ? [[candidate.caseNumber]] : []),
  ];
  const matchedIdentifiers = identifiers
    .filter((variants) => {
      const key = normalize(variants[0]);
      if (key.length < 4 || seen.has(key)) return false;
      seen.add(key);
      return variants.some((variant) => evidence.includes(` ${normalize(variant)} `));
    })
    .map((variants) => variants[0]);

  return {
    ...candidate,
    verificationStatus: matchedIdentifiers.length >= 2 ? "verified_official" : "no_comprobada",
    evidenceLevel: "full_html_text",
    checkedAt,
    matchedIdentifiers,
  };
}
