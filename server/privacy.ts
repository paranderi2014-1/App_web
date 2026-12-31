import type { Request, Response, NextFunction } from "express";

/**
 * Blocks transmission of private legal documents and case material to external
 * AI providers unless the server operator explicitly enables it.
 *
 * This guard is intentionally fail-closed. The SDK option store:false controls
 * provider-side storage behavior; it does not prevent the content leaving this
 * application or being processed by the external provider.
 */
export function createPrivateDocumentAiGuard(enabled: boolean) {
  return (_req: Request, res: Response, next: NextFunction): void => {
    if (enabled) {
      next();
      return;
    }

    res.status(503).json({
      error:
        "Modo privado activo: el procesamiento de documentos, expedientes y borradores mediante servicios externos está bloqueado. El contenido no fue enviado a ningún proveedor de IA.",
      code: "PRIVATE_DOCUMENT_MODE",
      externalProcessing: false,
      requiresExplicitServerOptIn: true,
    });
  };
}
