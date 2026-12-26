const OFFICIAL_PARAGUAY_LEGAL_HOSTS = [
  "bacn.gov.py", "csj.gov.py", "pj.gov.py", "gacetaoficial.gov.py",
  "silpy.congreso.gov.py", "congreso.gov.py", "presidencia.gov.py",
  "dnit.gov.py", "dncp.gov.py", "mtess.gov.py", "mic.gov.py", "mef.gov.py",
  "bcp.gov.py", "mspbs.gov.py", "mre.gov.py", "ministeriopublico.gov.py",
  "defensoriapublica.gov.py", "tsje.gov.py", "contraloria.gov.py", "set.gov.py",
];

export function isOfficialParaguayLegalSource(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
    const host = url.hostname.toLowerCase();
    return OFFICIAL_PARAGUAY_LEGAL_HOSTS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
  } catch {
    return false;
  }
}
