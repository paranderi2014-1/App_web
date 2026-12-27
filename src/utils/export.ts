import { AlignmentType, Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";

function safeFileSlug(title: string): string {
  return (
    title
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 60) || "lex_ia_paraguay"
  );
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportToTxt(title: string, content: string): void {
  const full = `${title}\n${"=".repeat(Math.min(60, Math.max(10, title.length)))}\n\n${content}\n\n---\nGenerado por Lex IA Paraguay · Carácter orientativo.\n`;
  const blob = new Blob([full], { type: "text/plain;charset=utf-8" });
  triggerBlobDownload(blob, `${safeFileSlug(title)}.txt`);
}

export async function exportToDocx(title: string, content: string, subtitle?: string): Promise<void> {
  const lines = content.split(/\r?\n/);
  const paragraphs: Paragraph[] = [
    new Paragraph({
      text: title,
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 160 },
    }),
  ];

  if (subtitle) {
    paragraphs.push(
      new Paragraph({
        children: [
          new TextRun({
            text: subtitle,
            italics: true,
            color: "4B5563",
            size: 20,
          }),
        ],
        spacing: { after: 200 },
      })
    );
  }

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line.trim()) {
      paragraphs.push(new Paragraph({ text: "", spacing: { after: 100 } }));
      continue;
    }
    if (line.startsWith("### ")) {
      paragraphs.push(
        new Paragraph({
          text: line.slice(4),
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 160, after: 80 },
        })
      );
    } else if (line.startsWith("## ")) {
      paragraphs.push(
        new Paragraph({
          text: line.slice(3),
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 200, after: 100 },
        })
      );
    } else if (line.startsWith("# ")) {
      paragraphs.push(
        new Paragraph({
          text: line.slice(2),
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 220, after: 120 },
        })
      );
    } else if (/^[-*]\s+/.test(line.trimStart())) {
      paragraphs.push(
        new Paragraph({
          text: line.trimStart().replace(/^[-*]\s+/, ""),
          bullet: { level: 0 },
          spacing: { after: 60 },
        })
      );
    } else {
      // Split basic **bold** spans safely without HTML injection
      const segments = line.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
      const runs = segments.map((seg) => {
        if (seg.startsWith("**") && seg.endsWith("**") && seg.length > 4) {
          return new TextRun({ text: seg.slice(2, -2), bold: true, size: 24, font: "Times New Roman" });
        }
        return new TextRun({ text: seg, size: 24, font: "Times New Roman" });
      });
      paragraphs.push(new Paragraph({ children: runs, spacing: { after: 100 } }));
    }
  }

  paragraphs.push(
    new Paragraph({
      children: [
        new TextRun({
          text: "Lex IA Paraguay · Documento generado para revisión profesional.",
          italics: true,
          color: "6B7280",
          size: 18,
        }),
      ],
      spacing: { before: 320 },
    })
  );

  const doc = new Document({
    creator: "Lex IA Paraguay",
    title,
    styles: {
      default: {
        document: {
          run: { font: "Times New Roman", size: 24 },
          paragraph: { alignment: AlignmentType.JUSTIFIED, spacing: { line: 360 } },
        },
      },
    },
    sections: [{
      properties: {
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
        },
      },
      children: paragraphs,
    }],
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, `${safeFileSlug(title)}.docx`);
}

/**
 * Generates a PDF-ready print view inside the current DOM (avoiding window.open
 * which is blocked in sandboxed iframes). Uses textContent only (zero HTML injection).
 */
export function exportToPdfPrint(title: string, content: string, subtitle?: string): void {
  const existing = document.getElementById("lex-print-root");
  if (existing) existing.remove();

  const printStyle = document.createElement("style");
  printStyle.textContent = "@page { size: A4; margin: 2.54cm; } @media print { #lex-print-root { position: static !important; overflow: visible !important; padding: 0 !important; } }";
  document.head.appendChild(printStyle);

  const root = document.createElement("div");
  root.id = "lex-print-root";
  root.style.position = "fixed";
  root.style.inset = "0";
  root.style.background = "#FFFFFF";
  root.style.color = "#111827";
  root.style.padding = "36px";
  root.style.zIndex = "99999";
  root.style.overflow = "auto";
  root.style.fontFamily = '"Times New Roman", Times, serif';
  root.style.fontSize = "12pt";
  root.style.textAlign = "justify";

  const h1 = document.createElement("h1");
  h1.textContent = title;
  h1.style.fontSize = "22px";
  h1.style.marginBottom = "8px";
  h1.style.color = "#162B4D";
  root.appendChild(h1);

  if (subtitle) {
    const sub = document.createElement("p");
    sub.textContent = subtitle;
    sub.style.fontSize = "12px";
    sub.style.color = "#4B5563";
    sub.style.marginBottom = "20px";
    root.appendChild(sub);
  }

  const body = document.createElement("pre");
  body.textContent = content;
  body.style.whiteSpace = "pre-wrap";
  body.style.wordBreak = "break-word";
  body.style.fontFamily = '"Times New Roman", Times, serif';
  body.style.textAlign = "justify";
  body.style.fontSize = "12pt";
  body.style.lineHeight = "1.5";
  root.appendChild(body);

  const footer = document.createElement("p");
  footer.textContent = "Lex IA Paraguay · Uso orientativo; no sustituye patrocinio legal matriculado.";
  footer.style.marginTop = "28px";
  footer.style.fontSize = "11px";
  footer.style.color = "#6B7280";
  root.appendChild(footer);

  document.body.appendChild(root);

  const cleanup = () => {
    root.remove();
    printStyle.remove();
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  window.print();
  // Fallback removal in case browser doesn't fire afterprint
  setTimeout(cleanup, 3000);
}

export function exportJsonData(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  triggerBlobDownload(blob, `${safeFileSlug(filename)}.json`);
}
