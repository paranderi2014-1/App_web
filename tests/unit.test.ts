import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import {
  assertSafeZipArchive,
  checkSlidingLimit,
  extractTextFromXlsxSafe,
  isAllowedMediaMagic,
  isPdfMagic,
  isZipMagic,
  resetRateLimitsForTest,
  validateDocumentFile,
  registerResearchOwner,
  verifyResearchOwner,
  DraftRequestSchema,
  isAllowedOrigin,
} from "../server/security.ts";
import {
  calculateParaguayDeadline,
  calculateParaguayLabor,
  getEasterSunday,
  getParaguayHolidaysForYear,
  isFeriaJudicial,
  MINIMUM_WAGE_PRESETS,
} from "../src/utils/paraguayLegal.ts";
import { partitionMigrationItems } from "../src/utils/migration.ts";
import { verifyLiveOrgMembership } from "../server/auth.ts";
import { PARAGUAY_LEGAL_CORPUS } from "../server/legalCorpus.ts";
import { isOfficialParaguayLegalSource } from "../server/legalSources.ts";
import { getLegalLibraryDocument, searchLegalLibrary } from "../server/legalLibrary.ts";

test("security: PDF magic bytes reject spoofed extensions", () => {
  const fakePdf = Buffer.from("not a pdf at all");
  assert.equal(isPdfMagic(fakePdf), false);
  const res = validateDocumentFile("contract.pdf", "application/pdf", fakePdf);
  assert.equal(res.ok, false);

  const realPdf = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj");
  assert.equal(isPdfMagic(realPdf), true);
  const okRes = validateDocumentFile("contract.pdf", "application/pdf", realPdf);
  assert.equal(okRes.ok, true);
});

test("security: Office OOXML rejects non-ZIP payloads and validates safe archives", async () => {
  const fakeDocx = Buffer.from("<html>evil</html>");
  assert.equal(isZipMagic(fakeDocx), false);
  assert.equal(
    validateDocumentFile("evil.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", fakeDocx).ok,
    false
  );

  const zip = new JSZip();
  zip.file("test.txt", "Contenido jurídico de prueba");
  const validZip = await zip.generateAsync({ type: "nodebuffer" });
  assert.equal(isZipMagic(validZip), true);
  const loaded = await assertSafeZipArchive(validZip);
  assert.ok(loaded.files["test.txt"]);
});

test("security: TXT rejects binary NUL payloads and unsupported extensions are denied", () => {
  const binary = Buffer.from([0x41, 0x00, 0x42, 0x43]);
  assert.equal(validateDocumentFile("notes.txt", "text/plain", binary).ok, false);
  assert.equal(validateDocumentFile("script.exe", "application/octet-stream", Buffer.from("MZ")).ok, false);
});

test("security: media magic bytes detect valid PNG/JPEG and reject spoofed image", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(isAllowedMediaMagic(png, "image/png"), true);
  assert.equal(isAllowedMediaMagic(Buffer.from("not png"), "image/png"), false);
});

test("security: sliding-window rate limiter enforces thresholds cleanly", () => {
  resetRateLimitsForTest();
  const base = 1_000_000;
  assert.equal(checkSlidingLimit("u:1", 2, 10_000, base).allowed, true);
  assert.equal(checkSlidingLimit("u:1", 2, 10_000, base + 1000).allowed, true);
  const blocked = checkSlidingLimit("u:1", 2, 10_000, base + 2000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);
  // After window expires, allowed again
  assert.equal(checkSlidingLimit("u:1", 2, 10_000, base + 11_000).allowed, true);
});

test("security: Deep Research ownership prevents cross-user access", () => {
  registerResearchOwner("int_123", "uid_a", "personal_uid_a");
  assert.equal(verifyResearchOwner("int_123", "uid_a", "personal_uid_a"), true);
  assert.equal(verifyResearchOwner("int_123", "uid_b", "personal_uid_b"), false);
  assert.equal(verifyResearchOwner("int_123", "uid_a", "other_org"), false);
  assert.equal(verifyResearchOwner("int_missing", "uid_a", "personal_uid_a"), false);
});

test("validation: DraftRequestSchema rejects non-string fields safely without throwing", () => {
  const bad = DraftRequestSchema.safeParse({ parties: 12345, facts: {} });
  assert.equal(bad.success, false);
  const empty = DraftRequestSchema.safeParse({ parties: "  ", facts: "", terms: "" });
  assert.equal(empty.success, false);
  const valid = DraftRequestSchema.safeParse({ parties: "Juan Pérez c/ Empresa S.A." });
  assert.equal(valid.success, true);
});

test("paraguay legal: minimum wage presets, IPS 9%, and labor liquidation", () => {
  const currentWage = MINIMUM_WAGE_PRESETS[0];
  assert.equal(currentWage.monthlyPyg, 3_044_000);

  const calc = calculateParaguayLabor({
    salary: 3_044_000,
    years: 6,
    months: 8, // >6 months => rounds up to 7 years indemnity
    dismissalType: "injustificado",
    daysWorkedMonth: 15,
    monthsWorkedYear: 6,
    includeNotice: true,
    deductIps: true,
  });

  assert.equal(calc.preavisoDays, 60); // > 60 and <= 120 months
  assert.equal(calc.seniorityYearsForIndemnity, 7);
  assert.equal(calc.isStable, false);
  assert.ok(calc.ipsWorkerDeduction > 0);
  assert.ok(Math.abs(calc.netTotal - (calc.grossTotal - calc.ipsWorkerDeduction)) < 0.01);
});

test("paraguay legal: Semana Santa, decree holidays, and CSJ January judicial recess", () => {
  // 2026 Easter Sunday is April 5, 2026 => Jueves Santo Apr 2, Viernes Santo Apr 3
  const easter2026 = getEasterSunday(2026);
  assert.equal(easter2026.getMonth(), 3);
  assert.equal(easter2026.getDate(), 5);

  const h2026 = getParaguayHolidaysForYear(2026);
  assert.ok(h2026.some((h) => h.date === "2026-04-02" && h.name === "Jueves Santo"));
  assert.ok(h2026.some((h) => h.date === "2026-04-03" && h.name === "Viernes Santo"));
  assert.ok(h2026.some((h) => h.date === "2026-06-22")); // Decreto 6.215/2026

  assert.equal(isFeriaJudicial(new Date(2026, 0, 15)), true);
  assert.equal(isFeriaJudicial(new Date(2026, 1, 1)), false);

  const dl = calculateParaguayDeadline({
    startDate: "2026-01-02",
    daysCount: 5,
    dayType: "habiles",
    includeFeriaJudicial: true,
  });
  assert.ok(dl !== null);
  assert.ok(dl!.skippedFeriaDays >= 20);
  assert.ok(dl!.dueDateIso.startsWith("2026-02-"));
});

test("migration: partitionMigrationItems deduplicates local, remote, and checkpoint entries", () => {
  const local = [
    { id: "a", title: "1" },
    { id: "b", title: "2" },
    { id: "b", title: "dup" },
    { id: "c", title: "3" },
    { id: "d", title: "4" },
  ];
  const remote = new Set(["b"]);
  const checkpoint = new Set(["draft:c"]);
  const res = partitionMigrationItems(local, remote, checkpoint, "draft");
  assert.deepEqual(res.toMigrate.map((x) => x.id), ["a", "d"]);
  assert.equal(res.skipped.length, 3);
});

test("security: JSZip XLSX extractor parses sharedStrings, inline strings, and numbers safely", async () => {
  const zip = new JSZip();
  zip.file(
    "xl/sharedStrings.xml",
    `<?xml version="1.0"?><sst><si><t>Expediente &amp; Parte</t></si><si><t>Monto Gs.</t></si></sst>`
  );
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0"?><workbook><sheets><sheet name="Liquidación" sheetId="1"/></sheets></workbook>`
  );
  zip.file(
    "xl/worksheets/sheet1.xml",
    `<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>Demanda &lt;Prueba&gt;</t></is></c><c r="B2"><v>3044000</v></c></row></sheetData></worksheet>`
  );
  const xlsxBuf = await zip.generateAsync({ type: "nodebuffer" });
  const text = await extractTextFromXlsxSafe(xlsxBuf);
  assert.ok(text.includes("--- Hoja: Liquidación ---"));
  assert.ok(text.includes("Expediente & Parte, Monto Gs."));
  assert.ok(text.includes("Demanda <Prueba>, 3044000"));
});

test("security: verifyLiveOrgMembership checks live Firestore doc and fails closed", async () => {
  // 1. Personal workspace succeeds without remote lookup
  let called = false;
  const personal = await verifyLiveOrgMembership("tok", "uid_123", "personal_uid_123", async () => {
    called = true;
    return new Response("{}", { status: 500 });
  });
  assert.equal(personal.ok, true);
  assert.equal(called, false);

  // 2. Active org member returns live role
  const active = await verifyLiveOrgMembership("tok_live", "uid_123", "org_estudio_1", async (url, init) => {
    assert.ok(String(url).includes("/organizations/org_estudio_1/members/uid_123"));
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer tok_live");
    return new Response(
      JSON.stringify({
        fields: {
          uid: { stringValue: "uid_123" },
          role: { stringValue: "abogado" },
        },
      }),
      { status: 200 }
    );
  });
  assert.equal(active.ok, true);
  if (active.ok) {
    assert.equal(active.orgRole, "abogado");
  }

  // 3. Revoked / removed member (404 or 403) MUST be denied regardless of old token claims
  const revoked = await verifyLiveOrgMembership("tok_stale_claim", "uid_123", "org_estudio_1", async () => {
    return new Response(JSON.stringify({ error: { status: "NOT_FOUND" } }), { status: 404 });
  });
  assert.equal(revoked.ok, false);
  if (!revoked.ok) assert.equal(revoked.status, 403);

  // 4. Invalid membership UID or unknown role rejected
  const badRole = await verifyLiveOrgMembership("tok", "uid_123", "org_estudio_1", async () => {
    return new Response(
      JSON.stringify({ fields: { uid: { stringValue: "uid_123" }, role: { stringValue: "superroot" } } }),
      { status: 200 }
    );
  });
  assert.equal(badRole.ok, false);
  if (!badRole.ok) assert.equal(badRole.code, "ORG_MEMBERSHIP_INVALID");

  // 5. Network / Firestore outage fails closed with 503 (never falls back to stale claims)
  const outage = await verifyLiveOrgMembership("tok", "uid_123", "org_estudio_1", async () => {
    throw new Error("network down");
  });
  assert.equal(outage.ok, false);
  if (!outage.ok) assert.equal(outage.status, 503);
});

test("security: verifyLiveOrgMembership targets lexia-paraguay-saas (default) database", async () => {
  let capturedUrl = "";
  const res = await verifyLiveOrgMembership("tok", "uid_1", "org_test", async (url) => {
    capturedUrl = String(url);
    return new Response(
      JSON.stringify({ fields: { uid: { stringValue: "uid_1" }, role: { stringValue: "owner" } } }),
      { status: 200 }
    );
  });
  assert.equal(res.ok, true);
  assert.ok(capturedUrl.includes("/projects/lexia-paraguay-saas/databases/(default)/documents/organizations/org_test/members/uid_1"));
});

test("security: assertSafeZipArchive rejects archives exceeding 500 entries", async () => {
  const zip = new JSZip();
  for (let i = 0; i < 505; i++) {
    zip.file(`f_${i}.txt`, "x");
  }
  const buf = await zip.generateAsync({ type: "nodebuffer" });
  await assert.rejects(() => assertSafeZipArchive(buf));
});

test("security: isAllowedOrigin accepts same-host / localhost and blocks cross-origin", () => {
  assert.equal(isAllowedOrigin({ headers: { host: "localhost:3000", origin: "http://localhost:3000" } } as any), true);
  assert.equal(isAllowedOrigin({ headers: { host: "localhost:3000", origin: "https://evil.example.com" } } as any), false);
});

test("legal corpus: unique IDs, valid official HTTPS URLs, legal statuses, and corrected Paraguayan norms", () => {
  const validStatuses = new Set(["vigente", "modificada", "derogada", "jurisprudencia", "proyecto"]);
  const seenIds = new Set<string>();
  for (const item of PARAGUAY_LEGAL_CORPUS) {
    assert.equal(seenIds.has(item.id), false, `Duplicate corpus id: ${item.id}`);
    seenIds.add(item.id);
    assert.ok(item.sourceUrl.startsWith("https://"), `Invalid URL for ${item.id}`);
    assert.ok(validStatuses.has(item.status), `Invalid status for ${item.id}: ${item.status}`);
    assert.ok(item.organ.trim().length > 0, `Missing organ for ${item.id}`);
  }

  const byId = new Map(PARAGUAY_LEGAL_CORPUS.map((i) => [i.id, i]));
  assert.ok(byId.get("ley-6480-eas")?.citation.includes("6480/2020"));
  assert.equal(byId.get("ley-6480-eas")?.status, "vigente");
  assert.ok(byId.get("ley-6446-bf")?.title.toLowerCase().includes("beneficiarios finales"));
  assert.equal(byId.get("ley-4017-firma")?.status, "derogada");
  assert.equal(byId.get("ley-6822-confianza")?.status, "vigente");
  assert.ok(byId.get("ley-7143-dnit")?.citation.includes("7143/2023"));
  assert.ok(byId.get("ley-7544-feriados")?.citation.includes("7544/2025"));
  assert.ok(byId.get("ley-6480-eas")?.sourceUrl.includes("/leyes-paraguayas/9100/"));
  assert.ok(byId.get("ley-4017-firma")?.sourceUrl.includes("/leyes-paraguayas/3550/"));
  assert.ok(byId.get("ley-7143-dnit")?.sourceUrl.includes("/leyes-paraguayas/12282/"));
  assert.ok(byId.get("decreto-6225-salario-2026")?.citation.includes("6.225/2026"));
  assert.ok(byId.get("acordada-1870-feria-2027")?.sourceUrl.includes("pj.gov.py"));
  assert.ok(byId.get("cp-art-187")?.citation.includes("187"));
  assert.ok(!byId.get("cp-art-187")?.citation.includes("184a"));
});

test("legal sources: only HTTPS official Paraguayan institutional domains are accepted", () => {
  assert.equal(isOfficialParaguayLegalSource("https://www.bacn.gov.py/leyes-paraguayas/"), true);
  assert.equal(isOfficialParaguayLegalSource("https://www.csj.gov.py/legislacion/"), true);
  assert.equal(isOfficialParaguayLegalSource("https://pj.gov.py/jurisprudencia"), true);
  assert.equal(isOfficialParaguayLegalSource("http://www.bacn.gov.py/leyes"), false);
  assert.equal(isOfficialParaguayLegalSource("https://bacn.gov.py.evil.example/"), false);
  assert.equal(isOfficialParaguayLegalSource("https://evil-bacn.gov.py/"), false);
  assert.equal(isOfficialParaguayLegalSource("https://user:pass@bacn.gov.py/"), false);
  assert.equal(isOfficialParaguayLegalSource("https://bacn.gov.py:8443/"), false);
  assert.equal(isOfficialParaguayLegalSource("not-a-url"), false);
});


test("legal library: CPC full text is indexed without claiming current consolidation",()=>{const doc=getLegalLibraryDocument("py-law-1337-1988");assert.ok(doc);assert.equal(doc?.versionStatus,"ORIGINAL_TEXT_NOT_CONSOLIDATED");assert.ok(typeof doc?.text==="string"&&doc.text.length>300000);assert.ok((doc?.articles as Array<unknown>)?.length>800);});
test("legal library: article 173 returns base text and identified amendment separately",()=>{const r=searchLegalLibrary("artículo 173");assert.ok(r.hits.some(h=>h.kind==="article"&&h.articleNumber==="173"));assert.ok(r.hits.some(h=>h.kind==="amendment"&&h.citation==="Ley N.º 4867/2013"));});
test("legal library: article 701 surfaces express repeal by Law 7424/2025",()=>{const r=searchLegalLibrary("artículo 701");assert.ok(r.hits.some(h=>h.kind==="amendment"&&h.citation==="Ley N.º 5330/2014"));assert.ok(r.hits.some(h=>h.kind==="repeal"&&String(h.citation).includes("7424/2025")));});
test("legal library: CSJ case keeps OCR warning visible",()=>{const d=getLegalLibraryDocument("py-csj-58859");assert.equal(d?.textQuality,"OCR_AND_LAYOUT_ERRORS_PRESENT");assert.ok(String(d?.citationWarning).includes("OCR"));});


test("legal library: Law 7758/2026 is surfaced as a timing issue, not as a repeal conclusion",()=>{const r=searchLegalLibrary("artículo 701");const h=r.hits.find(x=>x.id==="py-law-7758-2026");assert.ok(h);assert.equal(h.kind,"entry_into_force_amendment");assert.ok(String(h.versionStatus).includes("GRADUAL_TO_2030"));});


test("legal library: Law 7424 repeal date is calculated from Gazette 10 and Law 7758 gradual clause is retained",()=>{const r=getLegalLibraryDocument("py-law-7424-2025-art-200-c");const l=getLegalLibraryDocument("py-law-7758-2026");assert.equal(r?.calculatedEffectiveDate,"14-01-2026");assert.ok(String(r?.versionStatus).includes("GRADUAL_IMPLEMENTATION_SCOPE"));assert.ok(String(l?.text).includes("operatividad integral en el año 2030"));});
