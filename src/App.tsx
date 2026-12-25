/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from "react";
import {
  BookOpen,
  Calculator,
  FileText,
  Globe,
  Image as ImageIcon,
  LayoutGrid,
  Menu,
  MessageSquare,
  Mic,
  Search,
  X,
} from "lucide-react";
import type {
  AppView,
  ChatThread,
  CustomSemanticDoc,
  SavedDocumentRecord,
  SavedDraft,
} from "./types.ts";
import {
  loadChats,
  loadCustomCorpus,
  loadDocuments,
  loadDrafts,
  saveChats,
  saveCustomCorpus,
  saveDocuments,
  saveDrafts,
} from "./utils/storage.ts";
import { OverviewView } from "./components/OverviewView.tsx";
import { ChatView } from "./components/ChatView.tsx";
import { DocumentsView } from "./components/DocumentsView.tsx";
import { DraftsView } from "./components/DraftsView.tsx";
import { ResearchView } from "./components/ResearchView.tsx";
import { SemanticSearchView } from "./components/SemanticSearchView.tsx";
import { VoiceLiveView } from "./components/VoiceLiveView.tsx";
import { VisualsView } from "./components/VisualsView.tsx";
import { CalculatorsView } from "./components/CalculatorsView.tsx";

const NAV_ITEMS: Array<{
  id: AppView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "overview", label: "Panel principal", icon: LayoutGrid },
  { id: "chat", label: "Consultor jurídico", icon: MessageSquare },
  { id: "documents", label: "Expedientes", icon: FileText },
  { id: "drafts", label: "Redactor legal", icon: BookOpen },
  { id: "research", label: "Investigación", icon: Globe },
  { id: "search", label: "Búsqueda semántica", icon: Search },
  { id: "voice", label: "Voz y traducción", icon: Mic },
  { id: "visuals", label: "Estudio visual", icon: ImageIcon },
  { id: "calculators", label: "Calculadoras", icon: Calculator },
];

export default function App() {
  const [view, setView] = useState<AppView>("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [chats, setChats] = useState<ChatThread[]>(() => loadChats());
  const [docs, setDocs] = useState<SavedDocumentRecord[]>(() => loadDocuments());
  const [drafts, setDrafts] = useState<SavedDraft[]>(() => loadDrafts());
  const [customCorpus, setCustomCorpus] = useState<CustomSemanticDoc[]>(() => loadCustomCorpus());
  const [pendingDraft, setPendingDraft] = useState<{ title: string; content: string } | null>(null);

  useEffect(() => saveChats(chats), [chats]);
  useEffect(() => saveDocuments(docs), [docs]);
  useEffect(() => saveDrafts(drafts), [drafts]);
  useEffect(() => saveCustomCorpus(customCorpus), [customCorpus]);

  const currentNav = NAV_ITEMS.find((n) => n.id === view) ?? NAV_ITEMS[0];

  const handleNavigate = (next: AppView) => {
    setView(next);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSendToDraft = (content: string, title: string) => {
    setPendingDraft({ title, content });
    setView("drafts");
  };

  const handleIndexDocument = (item: CustomSemanticDoc) => {
    setCustomCorpus((prev) => {
      if (prev.some((x) => x.id === item.id)) return prev;
      return [item, ...prev];
    });
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-[#111827] flex">
      {/* Mobile Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/30 z-30 lg:hidden no-print"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`no-print fixed lg:sticky top-0 left-0 z-40 h-screen w-[252px] shrink-0 bg-white border-r border-[#E5E7EB] flex flex-col transition-transform duration-200 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="h-16 px-6 border-b border-[#E5E7EB] flex items-center justify-between">
          <button
            type="button"
            onClick={() => handleNavigate("overview")}
            className="font-editorial text-lg font-semibold tracking-tight text-[#162B4D] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Lex IA Paraguay
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1 text-[#4B5563] hover:text-[#111827]"
            aria-label="Cerrar menú"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-[#EEF2F7] text-[#162B4D] font-semibold"
                    : "text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] font-medium"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="px-6 py-4 border-t border-[#E5E7EB] text-[11px] text-[#6B7280] leading-relaxed">
          Orientación jurídica referencial. Verifica siempre vigencia normativa en fuentes oficiales
          (BACN, CSJ, Gaceta Oficial).
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print sticky top-0 z-20 h-16 px-4 sm:px-6 lg:px-8 bg-white border-b border-[#E5E7EB] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#4B5563] hover:text-[#111827] shrink-0"
              aria-label="Abrir menú"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-sm text-[#6B7280] truncate">
              <span className="hidden sm:inline">Lex IA Paraguay / </span>
              <span className="font-medium text-[#111827]">{currentNav.label}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={() => handleNavigate("chat")}
            className="px-4 py-2 text-xs font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Nueva consulta
          </button>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6">
          {view === "overview" && (
            <OverviewView
              onNavigate={handleNavigate}
              chats={chats}
              docs={docs}
              drafts={drafts}
            />
          )}
          {view === "chat" && (
            <ChatView
              threads={chats}
              onChangeThreads={setChats}
              onSendToDraft={handleSendToDraft}
            />
          )}
          {view === "documents" && (
            <DocumentsView
              docs={docs}
              onChangeDocs={setDocs}
              onIndexDocument={handleIndexDocument}
            />
          )}
          {view === "drafts" && (
            <DraftsView
              drafts={drafts}
              onChangeDrafts={setDrafts}
              initialContent={pendingDraft}
              onClearInitial={() => setPendingDraft(null)}
            />
          )}
          {view === "research" && <ResearchView />}
          {view === "search" && (
            <SemanticSearchView
              customDocs={customCorpus}
              onChangeCustomDocs={setCustomCorpus}
            />
          )}
          {view === "voice" && <VoiceLiveView />}
          {view === "visuals" && <VisualsView />}
          {view === "calculators" && <CalculatorsView />}
        </main>
      </div>
    </div>
  );
}
