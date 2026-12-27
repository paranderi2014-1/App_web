export type SourceHierarchy = "primaria" | "secundaria" | "no_autorizada";

export type OfficialSourceCategory =
  | "legislacion"
  | "publicacion_oficial"
  | "poder_judicial"
  | "gestion_csj"
  | "jurisprudencia"
  | "ingresos_judiciales";

export interface OfficialParaguaySourceInfo {
  id: string;
  label: string;
  url: string;
  host: string;
  category: OfficialSourceCategory;
  hierarchy: "primaria" | "secundaria";
  fallbackOrder: number;
  capabilities: string[];
  description: string;
}

export const OFFICIAL_PARAGUAY_SOURCE_CATALOG: readonly OfficialParaguaySourceInfo[] = [
  {
    id: "bacn",
    label: "BACN — Biblioteca y Archivo Central del Congreso Nacional",
    url: "https://www.bacn.gov.py/leyes-paraguayas",
    host: "bacn.gov.py",
    category: "legislacion",
    hierarchy: "primaria",
    fallbackOrder: 1,
    capabilities: ["leyes", "texto_base", "archivo_pdf"],
    description: "Fuente primaria de texto de leyes nacionales sancionadas y promulgadas.",
  },
  {
    id: "gaceta_oficial",
    label: "Gaceta Oficial de la Presidencia de la República",
    url: "https://www.gacetaoficial.gov.py/",
    host: "gacetaoficial.gov.py",
    category: "publicacion_oficial",
    hierarchy: "primaria",
    fallbackOrder: 2,
    capabilities: ["publicacion_oficial", "fecha_publicacion", "decretos", "leyes"],
    description: "Fuente primaria para constatar publicación oficial, número de Gaceta y cómputo de entrada en vigor.",
  },
  {
    id: "csj_legislacion",
    label: "CSJ — Base de Legislación y Relaciones Normativas",
    url: "https://www.csj.gov.py/legislacion/",
    host: "csj.gov.py",
    category: "legislacion",
    hierarchy: "primaria",
    fallbackOrder: 3,
    capabilities: ["vigencia", "modificaciones", "derogaciones", "reglamentaciones"],
    description: "Fuente primaria judicial para contrastar vigencia, modificaciones, ampliaciones y derogaciones.",
  },
  {
    id: "csj_jurisprudencia",
    label: "CSJ — Base de Jurisprudencia",
    url: "https://www.csj.gov.py/jurisprudencia/",
    host: "csj.gov.py",
    category: "jurisprudencia",
    hierarchy: "primaria",
    fallbackOrder: 4,
    capabilities: ["acuerdos_y_sentencias", "jurisprudencia", "salas_csj"],
    description: "Fuente primaria de jurisprudencia y Acuerdos y Sentencias de la Corte Suprema de Justicia.",
  },
  {
    id: "pj",
    label: "Poder Judicial del Paraguay",
    url: "https://www.pj.gov.py/",
    host: "pj.gov.py",
    category: "poder_judicial",
    hierarchy: "primaria",
    fallbackOrder: 5,
    capabilities: ["acordadas", "comunicados_oficiales", "feria_judicial", "noticias_judiciales"],
    description: "Portal institucional oficial del Poder Judicial (acordadas, resoluciones y avisos procesales).",
  },
  {
    id: "csj_gestion",
    label: "CSJ — Gestión y Servicios Judiciales",
    url: "https://www.csj.gov.py/gestion/",
    host: "csj.gov.py",
    category: "gestion_csj",
    hierarchy: "primaria",
    fallbackOrder: 6,
    capabilities: ["gestion_judicial", "tramites", "acordadas_operativas", "implementacion_gradual"],
    description: "Portal oficial de gestión judicial, implementación operativa y acordadas administrativas de la CSJ.",
  },
  {
    id: "csj_portal",
    label: "CSJ — Portal Institucional",
    url: "https://www.csj.gov.py/portal",
    host: "csj.gov.py",
    category: "poder_judicial",
    hierarchy: "primaria",
    fallbackOrder: 7,
    capabilities: ["resoluciones_csj", "institucional", "avisos"],
    description: "Portal principal de la Corte Suprema de Justicia de la República del Paraguay.",
  },
  {
    id: "csj_ingresos",
    label: "CSJ — Ingresos Judiciales",
    url: "https://apps.csj.gov.py/ingresos-judiciales",
    host: "apps.csj.gov.py",
    category: "ingresos_judiciales",
    hierarchy: "primaria",
    fallbackOrder: 8,
    capabilities: ["tasas_judiciales", "ingresos_judiciales", "liquidaciones_web"],
    description: "Sistema oficial de ingresos judiciales, tasas y liquidaciones electrónicas de la CSJ.",
  },
];

const OFFICIAL_PARAGUAY_LEGAL_HOSTS = [
  "bacn.gov.py", "csj.gov.py", "pj.gov.py", "gacetaoficial.gov.py",
  "silpy.congreso.gov.py", "congreso.gov.py", "presidencia.gov.py",
  "dnit.gov.py", "dncp.gov.py", "mtess.gov.py", "mic.gov.py", "mef.gov.py",
  "bcp.gov.py", "mspbs.gov.py", "mre.gov.py", "ministeriopublico.gov.py",
  "defensoriapublica.gov.py", "tsje.gov.py", "contraloria.gov.py", "set.gov.py",
];

const PRIMARY_HOSTS = [
  "bacn.gov.py",
  "gacetaoficial.gov.py",
  "csj.gov.py",
  "pj.gov.py",
  "presidencia.gov.py",
  "dnit.gov.py",
  "dncp.gov.py",
  "mtess.gov.py",
  "bcp.gov.py",
  "mef.gov.py",
  "tsje.gov.py",
  "contraloria.gov.py",
  "ministeriopublico.gov.py",
  "defensoriapublica.gov.py",
  "mspbs.gov.py",
  "mre.gov.py",
  "mic.gov.py",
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

export function classifySourceHierarchy(rawUrl: string): SourceHierarchy {
  if (!isOfficialParaguayLegalSource(rawUrl)) return "no_autorizada";
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    // SILpy / Congreso tracks bills (proyectos) and legislative history, not consolidated enacted law validity
    if (host === "silpy.congreso.gov.py" || host.endsWith(".silpy.congreso.gov.py")) {
      return "secundaria";
    }
    if (PRIMARY_HOSTS.some((domain) => host === domain || host.endsWith(`.${domain}`))) {
      return "primaria";
    }
    return "secundaria";
  } catch {
    return "no_autorizada";
  }
}

export function selectPrioritySources(
  preferredIds: string[] = [],
  limit = 4
): OfficialParaguaySourceInfo[] {
  const byId = new Map(OFFICIAL_PARAGUAY_SOURCE_CATALOG.map((s) => [s.id, s]));
  const selected: OfficialParaguaySourceInfo[] = [];
  const seen = new Set<string>();

  for (const id of preferredIds) {
    const found = byId.get(id);
    if (found && !seen.has(found.id)) {
      seen.add(found.id);
      selected.push(found);
    }
  }
  const ordered = [...OFFICIAL_PARAGUAY_SOURCE_CATALOG].sort((a, b) => a.fallbackOrder - b.fallbackOrder);
  for (const src of ordered) {
    if (!seen.has(src.id)) {
      seen.add(src.id);
      selected.push(src);
    }
  }
  return selected.slice(0, Math.max(1, Math.min(limit, OFFICIAL_PARAGUAY_SOURCE_CATALOG.length)));
}
