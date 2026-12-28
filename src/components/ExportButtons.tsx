import { useState } from "react";
import { Download, FileText, Printer } from "lucide-react";
import { exportToDocx, exportToPdfPrint, exportToTxt } from "../utils/export.ts";

interface ExportButtonsProps {
  title: string;
  content: string;
  subtitle?: string;
}

export function ExportButtons({ title, content, subtitle }: ExportButtonsProps) {
  const [busy, setBusy] = useState(false);

  if (!content.trim()) return null;

  const handleDocx = async () => {
    setBusy(true);
    try {
      await exportToDocx(title, content, subtitle);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={() => exportToTxt(title, content, subtitle)}
        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#374151] border border-[#D1D5DB] bg-white hover:bg-[#F3F4F6] rounded-md cursor-pointer"
        title="Exportar como TXT"
      >
        <Download className="w-3 h-3" />
        TXT
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleDocx()}
        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#162B4D] border border-[#D1D5DB] bg-white hover:bg-[#F3F4F6] rounded-md cursor-pointer disabled:opacity-50"
        title="Exportar como Word (.docx)"
      >
        <FileText className="w-3 h-3" />
        {busy ? "..." : "DOCX"}
      </button>
      <button
        type="button"
        onClick={() => exportToPdfPrint(title, content, subtitle)}
        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#162B4D] border border-[#D1D5DB] bg-white hover:bg-[#F3F4F6] rounded-md cursor-pointer"
        title="Imprimir / Guardar como PDF"
      >
        <Printer className="w-3 h-3" />
        PDF
      </button>
    </div>
  );
}
