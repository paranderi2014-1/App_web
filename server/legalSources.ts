export type SourceHierarchy = "primaria" | "secundaria" | "no_autorizada";

export type OfficialSourceCategory =
  | "legislacion"
  | "publicacion_oficial"
  | "poder_judicial"
  | "gestion_csj"
  | "jurisprudencia"
  | "ingresos_judiciales"
  | "electoral" | "tributario" | "contrataciones" | "laboral" | "niñez" | "mujer"
  | "ministerio_publico" | "defensa_publica" | "organos_extrajudiciales" | "administracion_publica";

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
  {id:"tsje",label:"TSJE — Tribunal Superior de Justicia Electoral",url:"https://www.tsje.gov.py/",host:"tsje.gov.py",category:"electoral",hierarchy:"primaria",fallbackOrder:9,capabilities:["justicia_electoral","elecciones","resoluciones","reglamentos_electorales"],description:"Fuente institucional para resoluciones y reglamentos electorales; contrastar las leyes en BACN y Gaceta Oficial."},
  {id:"dnit",label:"DNIT — Dirección Nacional de Ingresos Tributarios",url:"https://www.dnit.gov.py/",host:"dnit.gov.py",category:"tributario",hierarchy:"primaria",fallbackOrder:10,capabilities:["resoluciones_generales","tributario","aduanas","criterios_administrativos"],description:"Fuente institucional para resoluciones y criterios tributarios y aduaneros; las leyes se verifican en BACN y Gaceta Oficial."},
  {id:"dncp",label:"DNCP — Dirección Nacional de Contrataciones Públicas",url:"https://www.contrataciones.gov.py/",host:"contrataciones.gov.py",category:"contrataciones",hierarchy:"primaria",fallbackOrder:11,capabilities:["contratacion_publica","resoluciones","dictamenes","procedimientos"],description:"Fuente institucional para regulación, resoluciones y procedimientos de contratación pública."},
  {id:"mtess",label:"MTESS — Ministerio de Trabajo, Empleo y Seguridad Social",url:"https://www.mtess.gov.py/",host:"mtess.gov.py",category:"laboral",hierarchy:"primaria",fallbackOrder:12,capabilities:["resoluciones_laborales","salario_minimo","reglamentacion"],description:"Fuente institucional para resoluciones y reglamentación laboral y de seguridad social."},
  {id:"minna",label:"MINNA — Ministerio de la Niñez y la Adolescencia",url:"https://www.minna.gov.py/",host:"minna.gov.py",category:"niñez",hierarchy:"primaria",fallbackOrder:13,capabilities:["proteccion_integral","politicas_ninez","resoluciones"],description:"Fuente institucional complementaria para políticas, protocolos y actos administrativos sobre niñez."},
  {id:"ministerio_mujer",label:"Ministerio de la Mujer",url:"https://www.mujer.gov.py/",host:"mujer.gov.py",category:"mujer",hierarchy:"primaria",fallbackOrder:14,capabilities:["violencia_contra_mujeres","politicas_publicas","protocolos"],description:"Fuente institucional complementaria sobre derechos de las mujeres y protocolos."},
  {id:"ministerio_publico",label:"Ministerio Público — Fiscalía General del Estado",url:"https://www.ministeriopublico.gov.py/",host:"ministeriopublico.gov.py",category:"ministerio_publico",hierarchy:"primaria",fallbackOrder:15,capabilities:["resoluciones_fiscales","instrucciones_generales","comunicados"],description:"Fuente institucional para instrucciones y resoluciones del Ministerio Público; no sustituye ley ni jurisprudencia judicial."},
  {id:"defensa_publica",label:"Ministerio de la Defensa Pública",url:"https://www.mdp.gov.py/",host:"mdp.gov.py",category:"defensa_publica",hierarchy:"primaria",fallbackOrder:16,capabilities:["defensa_publica","reglamentos","resoluciones"],description:"Fuente institucional para reglamentos y resoluciones del servicio de defensa pública."},
  {id:"consejo_magistratura",label:"Consejo de la Magistratura",url:"https://www.cm.gov.py/",host:"cm.gov.py",category:"organos_extrajudiciales",hierarchy:"primaria",fallbackOrder:17,capabilities:["concursos","reglamentos","resoluciones"],description:"Fuente institucional para reglamentos, convocatorias y resoluciones del Consejo de la Magistratura."},
  {id:"jem",label:"Jurado de Enjuiciamiento de Magistrados",url:"https://www.jem.gov.py/",host:"jem.gov.py",category:"organos_extrajudiciales",hierarchy:"primaria",fallbackOrder:18,capabilities:["enjuiciamiento_magistrados","reglamentos","resoluciones"],description:"Fuente institucional para reglamentos y resoluciones del JEM."},
  {id:"mic",label:"MIC — Ministerio de Industria y Comercio",url:"https://www.mic.gov.py/",host:"mic.gov.py",category:"administracion_publica",hierarchy:"primaria",fallbackOrder:19,capabilities:["sociedades","eas","comercio","resoluciones"],description:"Fuente institucional para reglamentación y actos administrativos de industria y comercio."},
  {id:"mef",label:"MEF — Ministerio de Economía y Finanzas",url:"https://www.mef.gov.py/",host:"mef.gov.py",category:"administracion_publica",hierarchy:"primaria",fallbackOrder:20,capabilities:["finanzas_publicas","presupuesto","funcion_publica","resoluciones"],description:"Fuente institucional para reglamentación financiera, presupuestaria y administrativa."},
  { id: "mitic", label: "MITIC — Ministerio de Tecnologías de la Información y Comunicación", url: "https://www.mitic.gov.py/", host: "mitic.gov.py", category: "administracion_publica", hierarchy: "primaria", fallbackOrder: 21, capabilities: ["gobierno_digital", "firma_electronica", "interoperabilidad", "resoluciones"], description: "Fuente institucional para políticas, reglamentación y actos administrativos de gobierno digital y TIC." },
];

const OFFICIAL_PARAGUAY_LEGAL_HOSTS = [
  "bacn.gov.py", "csj.gov.py", "pj.gov.py", "gacetaoficial.gov.py",
  "silpy.congreso.gov.py", "congreso.gov.py", "presidencia.gov.py",
  "dnit.gov.py", "dncp.gov.py", "contrataciones.gov.py", "mtess.gov.py",
  "mic.gov.py", "mef.gov.py", "mitic.gov.py", "bcp.gov.py",
  "mspbs.gov.py", "mre.gov.py", "ministeriopublico.gov.py",
  "defensoriapublica.gov.py", "tsje.gov.py", "contraloria.gov.py",
  "set.gov.py", "minna.gov.py", "mujer.gov.py", "mdp.gov.py",
  "cm.gov.py", "jem.gov.py",
];

const PRIMARY_HOSTS = [
  "bacn.gov.py", "gacetaoficial.gov.py", "csj.gov.py", "pj.gov.py",
  "presidencia.gov.py", "dnit.gov.py", "dncp.gov.py", "contrataciones.gov.py",
  "mtess.gov.py", "bcp.gov.py", "mef.gov.py", "tsje.gov.py",
  "contraloria.gov.py", "ministeriopublico.gov.py", "defensoriapublica.gov.py",
  "minna.gov.py", "mujer.gov.py", "mdp.gov.py", "cm.gov.py",
  "jem.gov.py", "mic.gov.py", "mitic.gov.py", "mspbs.gov.py", "mre.gov.py",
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

export type LegalDocumentEvidenceType = "law_text" | "official_publication" | "jurisprudence" | "administrative_act" | "bill" | "institutional_notice" | "commentary" | "unknown";
export interface SourceEvidenceContext { documentType?: LegalDocumentEvidenceType; issuingBody?: string; }
/** REM-29: la autoridad depende del dominio, tipo documental y órgano emisor. */
export function classifySourceEvidence(rawUrl: string, context: SourceEvidenceContext = {}): SourceHierarchy {
  const domainLevel = classifySourceHierarchy(rawUrl);
  if (domainLevel === "no_autorizada") return domainLevel;
  let host = "", pathname = "";
  try { const parsed = new URL(rawUrl); host = parsed.hostname.toLowerCase(); pathname = parsed.pathname.toLowerCase(); }
  catch { return "no_autorizada"; }
  const type = context.documentType ?? "unknown";
  if (type === "bill" || type === "commentary") return "secundaria";
  if (type === "jurisprudence") {
    return (host === "csj.gov.py" || host.endsWith(".csj.gov.py")) &&
      (pathname.includes("jurisprudencia") || pathname.includes("acuerdos-y-sentencias") || pathname.includes("documentojurisprudencia")) ? "primaria" : "secundaria";
  }
  if (type === "law_text" || type === "official_publication") {
    const statutoryHosts = ["bacn.gov.py", "gacetaoficial.gov.py", "csj.gov.py"];
    return statutoryHosts.some((domain) => host === domain || host.endsWith("." + domain)) ? "primaria" : "secundaria";
  }
  if (type === "administrative_act" && context.issuingBody?.trim()) {
    const issuer = context.issuingBody.toLowerCase();
    const expected = [
      { names: ["tsje", "justicia electoral"], hosts: ["tsje.gov.py"] },
      { names: ["dnit", "ingresos tributarios"], hosts: ["dnit.gov.py"] },
      { names: ["dncp", "contrataciones publicas"], hosts: ["contrataciones.gov.py"] },
      { names: ["mtess", "trabajo"], hosts: ["mtess.gov.py"] },
      { names: ["csj", "corte suprema", "poder judicial"], hosts: ["csj.gov.py", "pj.gov.py"] },
      { names: ["mic", "industria y comercio"], hosts: ["mic.gov.py"] },
      { names: ["mef", "economia y finanzas"], hosts: ["mef.gov.py"] },
      { names: ["mitic", "tecnologias de la informacion"], hosts: ["mitic.gov.py"] },
    ];
    const rule = expected.find((entry) => entry.names.some((name) => issuer.includes(name)));
    if (rule && !rule.hosts.some((domain) => host === domain || host.endsWith("." + domain))) return "secundaria";
  }
  if (type === "institutional_notice" && host === "silpy.congreso.gov.py") return "secundaria";
  return domainLevel;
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
