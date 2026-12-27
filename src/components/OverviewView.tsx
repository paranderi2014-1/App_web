import { ArrowUpRight, BookOpen, FileText, Globe, Mic, Scale, Search, Sparkles } from "lucide-react";
import type { AppView, ChatThread, SavedDocumentRecord, SavedDraft } from "../types.ts";
import { formatShortDate } from "../utils/storage.ts";

interface OverviewViewProps {
  onNavigate: (view: AppView) => void;
  chats: ChatThread[];
  docs: SavedDocumentRecord[];
  drafts: SavedDraft[];
  corpusCount?: number;
  isAuthenticated?: boolean;
}

const HERO_IMG = "/src/assets/images/hero_legal_library_1798179570056.jpg";
const COURTHOUSE_IMG = "/src/assets/images/courthouse_architecture_1798179570241.jpg";
const DOSSIER_IMG = "/src/assets/images/legal_desk_dossier_1798179570199.jpg";

const CORE_CODES = [
  { name: "Constitución Nacional", ref: "1992", area: "Derechos, amparo y hábeas data" },
  { name: "Código Civil Paraguayo", ref: "Ley N° 1183/85", area: "Contratos, reales y sucesiones" },
  { name: "Código Procesal Civil", ref: "Ley N° 1337/88", area: "Plazos, juicios y recursos" },
  { name: "Código del Trabajo", ref: "Ley N° 213/93", area: "Preaviso, despido y estabilidad" },
  { name: "Código Penal Paraguayo", ref: "Ley N° 1160/97", area: "Hechos punibles y reformas" },
  { name: "Sistema Tributario y DNIT", ref: "Ley N° 6380/19 · 7143/23", area: "IRE, IDU, IVA, IRP y Aduanas" },
  { name: "Contrataciones Públicas", ref: "Ley N° 7021/22", area: "Licitaciones y protestas (DNCP)" },
  { name: "Empresas por Acciones Simplificadas", ref: "Ley N° 6480/20", area: "Constitución societaria EAS (SUACE)" },
  { name: "Beneficiarios Finales", ref: "Ley N° 6446/19", area: "Registro de personas y control societario" },
  { name: "Firma y Servicios de Confianza", ref: "Ley N° 6822/21", area: "Deroga la Ley N° 4017/2010" },
];

export function OverviewView({
  onNavigate,
  chats,
  docs,
  drafts,
  corpusCount,
  isAuthenticated,
}: OverviewViewProps) {
  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-12">
      {/* Editorial Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 border border-[#E5E7EB] bg-white overflow-hidden items-stretch">
        <div className="lg:col-span-7 p-8 lg:p-10 flex flex-col justify-between gap-8">
          <div className="space-y-4">
            <p className="text-xs font-medium tracking-wide text-[#9E1B32]">
              Derecho de la República del Paraguay
            </p>
            <h1 className="text-3xl lg:text-4xl font-semibold leading-tight text-[#111827] max-w-xl">
              Análisis jurídico, redacción forense e investigación normativa en un solo escritorio.
            </h1>
            <p className="text-[15px] leading-relaxed text-[#4B5563] max-w-xl">
              Consulta códigos y leyes paraguayas con citas verificables, audita expedientes PDF,
              Word o Excel, redacta escritos judiciales, compara cláusulas por similitud semántica y
              conversa o traduce audiencias en tiempo real.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate("chat")}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Abrir consultor jurídico
            </button>
            <button
              type="button"
              onClick={() => onNavigate("documents")}
              className="px-5 py-2.5 text-sm font-medium text-[#162B4D] border border-[#D1D5DB] hover:bg-[#F6F7F9] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Analizar expediente
            </button>
          </div>
        </div>
        <div className="lg:col-span-5 relative min-h-[260px] lg:min-h-full bg-[#162B4D]">
          <img
            src={HERO_IMG}
            alt="Biblioteca jurídica moderna en Asunción, Paraguay"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </section>

      {/* Workspace Summary Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 border-y border-[#E5E7EB] divide-y lg:divide-y-0 lg:divide-x divide-[#E5E7EB] bg-white">
        <div className="p-5">
          <p className="text-xs text-[#6B7280]">Consultas guardadas</p>
          <p className="mt-1 text-2xl font-semibold text-[#111827] font-mono tabular-nums">
            {chats.length}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#6B7280]">Expedientes analizados</p>
          <p className="mt-1 text-2xl font-semibold text-[#111827] font-mono tabular-nums">
            {docs.length}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#6B7280]">Borradores redactados</p>
          <p className="mt-1 text-2xl font-semibold text-[#111827] font-mono tabular-nums">
            {drafts.length}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#6B7280]">Normas en índice semántico</p>
          <p className="mt-1 text-2xl font-semibold text-[#111827] font-mono tabular-nums">
            {typeof corpusCount === "number" ? corpusCount : "—"}
          </p>
        </div>
      </section>

      {/* Core Workflows Grid */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <h2 className="text-xl font-semibold text-[#111827]">Herramientas del estudio</h2>
          <p className="text-xs text-[#6B7280]">Acceso directo a cada módulo</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          <button
            type="button"
            onClick={() => onNavigate("research")}
            className="group text-left bg-white border border-[#E5E7EB] hover:border-[#162B4D] transition-colors overflow-hidden flex flex-col cursor-pointer"
          >
            <div className="h-36 w-full bg-[#162B4D] overflow-hidden">
              <img
                src={COURTHOUSE_IMG}
                alt="Arquitectura institucional judicial"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
            </div>
            <div className="p-5 flex-1 flex flex-col justify-between gap-3">
              <div>
                <p className="text-xs text-[#6B7280]">BACN · CSJ · DNIT · DNCP</p>
                <h3 className="mt-1 text-base font-semibold text-[#111827]">
                  Investigación normativa
                </h3>
                <p className="mt-1.5 text-sm text-[#4B5563] leading-relaxed">
                  Informes con búsqueda web fundamentada en fuentes oficiales y modo autónomo de
                  investigación profunda.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#162B4D]">
                <Globe className="w-3.5 h-3.5" />
                Investigar ahora
                <ArrowUpRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("documents")}
            className="group text-left bg-white border border-[#E5E7EB] hover:border-[#162B4D] transition-colors overflow-hidden flex flex-col cursor-pointer"
          >
            <div className="h-36 w-full bg-[#1F2937] overflow-hidden">
              <img
                src={DOSSIER_IMG}
                alt="Expediente jurídico sobre escritorio"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
            </div>
            <div className="p-5 flex-1 flex flex-col justify-between gap-3">
              <div>
                <p className="text-xs text-[#6B7280]">PDF · DOCX · XLSX · PPTX</p>
                <h3 className="mt-1 text-base font-semibold text-[#111827]">
                  Análisis de expedientes
                </h3>
                <p className="mt-1.5 text-sm text-[#4B5563] leading-relaxed">
                  Extrae partes, fechas críticas, montos, riesgos contractuales y responde preguntas
                  sobre el archivo cargado.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#162B4D]">
                <FileText className="w-3.5 h-3.5" />
                Cargar archivo
                <ArrowUpRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </button>

          <div className="bg-white border border-[#E5E7EB] divide-y divide-[#E5E7EB] flex flex-col">
            <button
              type="button"
              onClick={() => onNavigate("drafts")}
              className="flex-1 p-5 text-left hover:bg-[#F9FAFB] transition-colors flex items-start justify-between gap-3 cursor-pointer"
            >
              <div>
                <p className="text-xs text-[#6B7280]">Contratos · Demandas · Dictámenes</p>
                <h3 className="mt-1 text-sm font-semibold text-[#111827]">Redactor legal</h3>
              </div>
              <BookOpen className="w-4 h-4 text-[#162B4D] shrink-0 mt-1" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate("search")}
              className="flex-1 p-5 text-left hover:bg-[#F9FAFB] transition-colors flex items-start justify-between gap-3 cursor-pointer"
            >
              <div>
                <p className="text-xs text-[#6B7280]">Similitud semántica y multimodal</p>
                <h3 className="mt-1 text-sm font-semibold text-[#111827]">Buscador vectorial</h3>
              </div>
              <Search className="w-4 h-4 text-[#162B4D] shrink-0 mt-1" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate("voice")}
              className="flex-1 p-5 text-left hover:bg-[#F9FAFB] transition-colors flex items-start justify-between gap-3 cursor-pointer"
            >
              <div>
                <p className="text-xs text-[#6B7280]">Español · Guaraní · Portugués · Inglés</p>
                <h3 className="mt-1 text-sm font-semibold text-[#111827]">
                  Voz y traducción en vivo
                </h3>
              </div>
              <Mic className="w-4 h-4 text-[#162B4D] shrink-0 mt-1" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate("calculators")}
              className="flex-1 p-5 text-left hover:bg-[#F9FAFB] transition-colors flex items-start justify-between gap-3 cursor-pointer"
            >
              <div>
                <p className="text-xs text-[#6B7280]">Liquidación laboral · Plazos CPC</p>
                <h3 className="mt-1 text-sm font-semibold text-[#111827]">Calculadoras legales</h3>
              </div>
              <Scale className="w-4 h-4 text-[#162B4D] shrink-0 mt-1" />
            </button>
          </div>
        </div>
      </section>

      {/* Two-column lower section: Corpus Directory + Recent Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-2.5">
            <h2 className="text-lg font-semibold text-[#111827]">
              Marco normativo de referencia
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("search")}
              className="text-xs font-medium text-[#162B4D] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Buscar artículos
            </button>
          </div>
          <div className="bg-white border border-[#E5E7EB] divide-y divide-[#E5E7EB]">
            {CORE_CODES.map((code) => (
              <div
                key={code.name}
                className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-[#F9FAFB] transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#111827] truncate">{code.name}</p>
                  <p className="text-xs text-[#6B7280] truncate">{code.area}</p>
                </div>
                <span className="text-xs font-mono text-[#162B4D] tabular-nums whitespace-nowrap shrink-0">
                  {code.ref}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-2.5">
            <h2 className="text-lg font-semibold text-[#111827]">Actividad reciente</h2>
            <button
              type="button"
              onClick={() => onNavigate("chat")}
              className="text-xs font-medium text-[#162B4D] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Nueva consulta
            </button>
          </div>

          {chats.length === 0 && docs.length === 0 && drafts.length === 0 ? (
            <div className="bg-white border border-[#E5E7EB] p-6 space-y-3">
              <Sparkles className="w-5 h-5 text-[#162B4D]" />
              <p className="text-sm font-medium text-[#111827]">Tu historial está vacío</p>
              <p className="text-xs text-[#6B7280] leading-relaxed">
                {isAuthenticated
                  ? "Tus consultas, análisis de expedientes y borradores se sincronizan en Cloud Firestore con tu cuenta de Google."
                  : "En modo invitado tus borradores se guardan en este navegador. Inicia sesión con Google para sincronizar en Cloud Firestore."}
              </p>
              <button
                type="button"
                onClick={() => onNavigate("chat")}
                className="mt-1 px-4 py-2 text-xs font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] rounded-md transition-colors cursor-pointer"
              >
                Iniciar primera consulta
              </button>
            </div>
          ) : (
            <div className="bg-white border border-[#E5E7EB] divide-y divide-[#E5E7EB]">
              {docs.slice(0, 3).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onNavigate("documents")}
                  className="w-full px-4 py-3 text-left hover:bg-[#F9FAFB] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#111827] truncate">{d.fileName}</p>
                    <p className="text-xs text-[#6B7280]">
                      Expediente · {formatShortDate(d.analyzedAt)}
                    </p>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />
                </button>
              ))}
              {drafts.slice(0, 2).map((dr) => (
                <button
                  key={dr.id}
                  type="button"
                  onClick={() => onNavigate("drafts")}
                  className="w-full px-4 py-3 text-left hover:bg-[#F9FAFB] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#111827] truncate">{dr.title}</p>
                    <p className="text-xs text-[#6B7280]">
                      Borrador · {formatShortDate(dr.updatedAt)}
                    </p>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />
                </button>
              ))}
              {chats.slice(0, 3).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onNavigate("chat")}
                  className="w-full px-4 py-3 text-left hover:bg-[#F9FAFB] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#111827] truncate">{c.title}</p>
                    <p className="text-xs text-[#6B7280]">
                      Consulta · {formatShortDate(c.updatedAt)}
                    </p>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="border-t border-[#E5E7EB] pt-5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#6B7280]">
        <p>
          Verificación jurídica dinámica activa: fuentes oficiales paraguayas (BACN, Gaceta Oficial, CSJ y PJ), control temporal y clasificación de vigencia.
        </p>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => onNavigate("research")}
            className="text-[#162B4D] hover:underline font-medium cursor-pointer"
          >
            Investigación y biblioteca
          </button>
          <button
            type="button"
            onClick={() => onNavigate("account")}
            className="text-[#162B4D] hover:underline font-medium cursor-pointer"
          >
            Estado de fuentes
          </button>
        </div>
      </section>
    </div>
  );
}
