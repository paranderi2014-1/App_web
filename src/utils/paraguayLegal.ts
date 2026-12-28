/**
 * Official Paraguayan legal constants & pure calculators.
 * Sources verified via MTESS, IPS, BACN, Ley N° 7544/2025, and CSJ.
 * Always display source and update date alongside legal figures.
 */

export interface MinimumWagePreset {
  id: string;
  label: string;
  monthlyPyg: number;
  dailyJornalPyg: number;
  effectiveFrom: string;
  source: string;
  updatedAt: string;
}

export const MINIMUM_WAGE_PRESETS: MinimumWagePreset[] = [
  {
    id: "2026-07",
    label: "Salario mínimo vigente (desde 01/07/2026)",
    monthlyPyg: 3_044_000,
    dailyJornalPyg: 117_077,
    effectiveFrom: "2026-07-01",
    source: "Decreto N° 6.225 (17/06/2026) y Res. MTESS N° 670/2026",
    updatedAt: "2026-07-01",
  },
  {
    id: "2025-07",
    label: "Salario mínimo anterior (01/07/2025 – 30/06/2026)",
    monthlyPyg: 2_899_048,
    dailyJornalPyg: 111_502,
    effectiveFrom: "2025-07-01",
    source: "Decreto N° 4.122 (27/06/2025) y Res. MTESS N° 677/2025",
    updatedAt: "2025-07-01",
  },
];

export const IPS_RATES = {
  workerRate: 0.09, // 9% aporte obrero (Decreto Ley 1860/50, Ley 427/73)
  employerRate: 0.165, // 16.5% aporte patronal
  source: "Decreto Ley N° 1860/1950 (Ley N° 375/56) y Ley N° 427/1973",
  updatedAt: "2026-07-01",
};

export interface HolidayEntry {
  date: string; // YYYY-MM-DD
  name: string;
  kind: "fijo" | "semana_santa" | "decreto_traslado";
  source: string;
}

/**
 * Meeus/Jones/Butcher Gregorian Easter algorithm.
 * Returns Date for Easter Sunday (local noon to avoid DST shift).
 */
export function getEasterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day, 12, 0, 0);
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export const FIXED_HOLIDAYS: Array<{ mmdd: string; name: string; source: string }> = [
  { mmdd: "01-01", name: "Año Nuevo", source: "Ley N° 7544/2025" },
  { mmdd: "03-01", name: "Día de los Héroes (móvil por decreto)", source: "Ley N° 7544/2025" },
  { mmdd: "05-01", name: "Día del Trabajador", source: "Ley N° 7544/2025" },
  { mmdd: "05-14", name: "Independencia Nacional", source: "Ley N° 7544/2025" },
  { mmdd: "05-15", name: "Independencia Nacional", source: "Ley N° 7544/2025" },
  { mmdd: "06-12", name: "Paz del Chaco (móvil por decreto)", source: "Ley N° 7544/2025" },
  { mmdd: "08-15", name: "Fundación de Asunción", source: "Ley N° 7544/2025" },
  { mmdd: "09-29", name: "Victoria de Boquerón (móvil por decreto)", source: "Ley N° 7544/2025" },
  { mmdd: "12-08", name: "Virgen de Caacupé", source: "Ley N° 7544/2025" },
  { mmdd: "12-25", name: "Navidad", source: "Ley N° 7544/2025" },
];

/**
 * Official decree adjustments recorded by year.
 * Abogados can also add/override decree dates dynamically in the UI.
 */
export const OFFICIAL_DECREE_HOLIDAYS: Record<number, { removes: string[]; adds: HolidayEntry[] }> = {
  2025: {
    removes: [],
    adds: [
      {
        date: "2025-03-03",
        name: "Día de los Héroes (traslado oficial)",
        kind: "decreto_traslado",
        source: "Decreto N° 3.047/2024",
      },
      {
        date: "2025-06-16",
        name: "Paz del Chaco (traslado oficial)",
        kind: "decreto_traslado",
        source: "Decreto N° 3.047/2024",
      },
    ],
  },
  2026: {
    removes: [],
    adds: [
      {
        date: "2026-06-22",
        name: "Jura de la Constitución Nacional (traslado oficial)",
        kind: "decreto_traslado",
        source: "Decreto N° 6.215/2026 / Ley N° 7544/2025",
      },
    ],
  },
};

export function getParaguayHolidaysForYear(
  year: number,
  extraDecreeDates: string[] = []
): HolidayEntry[] {
  const result: HolidayEntry[] = [];

  for (const h of FIXED_HOLIDAYS) {
    result.push({
      date: `${year}-${h.mmdd}`,
      name: h.name,
      kind: "fijo",
      source: h.source,
    });
  }

  // Semana Santa (Jueves Santo y Viernes Santo)
  const easter = getEasterSunday(year);
  const holyThursday = new Date(easter);
  holyThursday.setDate(easter.getDate() - 3);
  const goodFriday = new Date(easter);
  goodFriday.setDate(easter.getDate() - 2);

  result.push({
    date: toIsoDate(holyThursday),
    name: "Jueves Santo",
    kind: "semana_santa",
    source: "Ley N° 7544/2025 (Semana Santa)",
  });
  result.push({
    date: toIsoDate(goodFriday),
    name: "Viernes Santo",
    kind: "semana_santa",
    source: "Ley N° 7544/2025 (Semana Santa)",
  });

  const decree = OFFICIAL_DECREE_HOLIDAYS[year];
  if (decree) {
    const removeSet = new Set(decree.removes);
    const filtered = result.filter((item) => !removeSet.has(item.date));
    result.length = 0;
    result.push(...filtered, ...decree.adds);
  }

  for (const customDate of extraDecreeDates) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(customDate) && customDate.startsWith(`${year}-`)) {
      if (!result.some((r) => r.date === customDate)) {
        result.push({
          date: customDate,
          name: "Feriado / traslado agregado manualmente",
          kind: "decreto_traslado",
          source: "Decreto agregado por el usuario",
        });
      }
    }
  }

  return result.sort((a, b) => a.date.localeCompare(b.date));
}

export function isFeriaJudicial(date: Date): boolean {
  // CSJ feria judicial runs January 1 to January 31 each year
  return date.getMonth() === 0;
}

export interface LaborCalculationInput {
  salary: number;
  years: number;
  months: number;
  dismissalType: "injustificado" | "renuncia" | "justificado";
  daysWorkedMonth: number;
  monthsWorkedYear: number;
  includeNotice: boolean;
  deductIps: boolean;
}

export interface LaborCalculationOutput {
  dailySalary: number;
  preavisoDays: number;
  preaviso: number;
  indemnizacion: number;
  isStable: boolean;
  seniorityYearsForIndemnity: number;
  vacPropDays: number;
  vacaciones: number;
  salarioDias: number;
  aguinaldo: number;
  ipsTaxableBase: number;
  ipsWorkerDeduction: number;
  ipsEmployerContribution: number;
  grossTotal: number;
  netTotal: number;
}

export function calculateParaguayLabor(input: LaborCalculationInput): LaborCalculationOutput {
  const safeSalary = Math.max(0, Number(input.salary) || 0);
  const safeYears = Math.max(0, Math.min(60, Math.floor(Number(input.years) || 0)));
  const safeMonths = Math.max(0, Math.min(11, Math.floor(Number(input.months) || 0)));
  const safeDaysMonth = Math.max(0, Math.min(30, Number(input.daysWorkedMonth) || 0));
  const safeMonthsYear = Math.max(1, Math.min(12, Number(input.monthsWorkedYear) || 1));

  const dailySalary = safeSalary / 30;
  const totalMonths = safeYears * 12 + safeMonths;
  const seniorityYearsForIndemnity = safeYears + (safeMonths > 6 ? 1 : 0);

  let preavisoDays = 0;
  if (input.dismissalType === "injustificado" && input.includeNotice) {
    if (totalMonths <= 12) preavisoDays = 30;
    else if (totalMonths <= 60) preavisoDays = 45;
    else if (totalMonths <= 120) preavisoDays = 60;
    else preavisoDays = 90;
  }
  const preaviso = preavisoDays * dailySalary;

  const isStable = safeYears >= 10;
  const indemnizacion =
    input.dismissalType === "injustificado"
      ? seniorityYearsForIndemnity * 15 * dailySalary * (isStable ? 2 : 1)
      : 0;

  const vacAnnualDays = safeYears < 5 ? 12 : safeYears < 10 ? 18 : 30;
  const vacPropDays = (vacAnnualDays / 12) * safeMonthsYear;
  const vacaciones = vacPropDays * dailySalary;

  const salarioDias = safeDaysMonth * dailySalary;

  // Aguinaldo Art. 243 CT (doceava parte de las remuneraciones del año)
  const aguinaldo = (safeSalary * Math.max(0, safeMonthsYear - 1) + salarioDias) / 12;

  // IPS (9% obrero / 16.5% patronal): se calcula sobre salario y vacaciones pagadas,
  // EXCLUYENDO aguinaldo e indemnizaciones resarcitorias.
  const ipsTaxableBase = salarioDias + vacaciones;
  const ipsWorkerDeduction = input.deductIps ? ipsTaxableBase * IPS_RATES.workerRate : 0;
  const ipsEmployerContribution = ipsTaxableBase * IPS_RATES.employerRate;

  const grossTotal = preaviso + indemnizacion + vacaciones + salarioDias + aguinaldo;
  const netTotal = Math.max(0, grossTotal - ipsWorkerDeduction);

  return {
    dailySalary,
    preavisoDays,
    preaviso,
    indemnizacion,
    isStable,
    seniorityYearsForIndemnity,
    vacPropDays,
    vacaciones,
    salarioDias,
    aguinaldo,
    ipsTaxableBase,
    ipsWorkerDeduction,
    ipsEmployerContribution,
    grossTotal,
    netTotal,
  };
}

export interface DeadlineCalculationInput {
  startDate: string; // YYYY-MM-DD
  daysCount: number;
  dayType: "habiles" | "corridos";
  includeFeriaJudicial: boolean;
  extraDecreeDates?: string[];
  sourceCitation?: string;
  sourceUrl?: string;
  triggerEvent?: string;
  humanConfirmed?: boolean;
}

export interface DeadlineCalculationOutput {
  dueDateIso: string;
  dueDateLabel: string;
  graceDateIso: string;
  graceDateLabel: string;
  skippedHolidays: HolidayEntry[];
  skippedFeriaDays: number;
  sourceCitation: string;
  sourceUrl: string;
  triggerEvent: string;
  humanConfirmed: boolean;
  verificationStatus: "no_comprobada" | "user_confirmed_pending_official_check";
  verificationNote: string;
}

function isOfficialGovPyUrl(rawUrl: string): boolean {
  try { const url = new URL(rawUrl); return url.protocol === "https:" && (url.hostname === "gov.py" || url.hostname.endsWith(".gov.py")); }
  catch { return false; }
}

export function calculateParaguayDeadline(
  input: DeadlineCalculationInput
): DeadlineCalculationOutput | null {
  const start = new Date(`${input.startDate}T12:00:00`);
  if (Number.isNaN(start.getTime())) return null;

  const holidayCache = new Map<number, Map<string, HolidayEntry>>();
  const getHoliday = (d: Date): HolidayEntry | undefined => {
    const y = d.getFullYear();
    if (!holidayCache.has(y)) {
      const m = new Map<string, HolidayEntry>();
      for (const h of getParaguayHolidaysForYear(y, input.extraDecreeDates)) {
        m.set(h.date, h);
      }
      holidayCache.set(y, m);
    }
    return holidayCache.get(y)?.get(toIsoDate(d));
  };

  const isNonWorking = (d: Date): { skip: boolean; reason?: "holiday" | "feria" | "weekend"; holiday?: HolidayEntry } => {
    if (input.includeFeriaJudicial && isFeriaJudicial(d)) {
      return { skip: true, reason: "feria" };
    }
    const dow = d.getDay();
    if (dow === 0 || dow === 6) {
      return { skip: true, reason: "weekend" };
    }
    const h = getHoliday(d);
    if (h) {
      return { skip: true, reason: "holiday", holiday: h };
    }
    return { skip: false };
  };

  const current = new Date(start);
  let counted = 0;
  let skippedFeriaDays = 0;
  const skippedHolidayMap = new Map<string, HolidayEntry>();
  const target = Math.max(1, Math.min(365, Math.floor(Number(input.daysCount) || 1)));

  let safetyLoops = 0;
  while (counted < target && safetyLoops < 1500) {
    safetyLoops++;
    current.setDate(current.getDate() + 1);
    if (input.dayType === "corridos") {
      counted++;
      continue;
    }
    const check = isNonWorking(current);
    if (!check.skip) {
      counted++;
    } else if (check.reason === "feria") {
      skippedFeriaDays++;
    } else if (check.reason === "holiday" && check.holiday) {
      skippedHolidayMap.set(check.holiday.date, check.holiday);
    }
  }

  // Next business day for Art. 150 CPC grace period (until 09:00 hs)
  const grace = new Date(current);
  grace.setDate(grace.getDate() + 1);
  let graceGuard = 0;
  while (graceGuard < 90 && isNonWorking(grace).skip) {
    graceGuard++;
    grace.setDate(grace.getDate() + 1);
  }

  const fmt = (d: Date) =>
    new Intl.DateTimeFormat("es-PY", {
      weekday: "long",
      day: "2-digit",
      month: "long",
      year: "numeric",
    }).format(d);

  return {
    dueDateIso: toIsoDate(current),
    dueDateLabel: fmt(current),
    graceDateIso: toIsoDate(grace),
    graceDateLabel: fmt(grace),
    skippedHolidays: Array.from(skippedHolidayMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    skippedFeriaDays,
    sourceCitation: input.sourceCitation?.trim().slice(0, 240) ?? "",
    sourceUrl: input.sourceUrl?.trim().slice(0, 1000) ?? "",
    triggerEvent: input.triggerEvent?.trim().slice(0, 300) ?? "",
    humanConfirmed: Boolean(input.humanConfirmed),
    verificationStatus: input.humanConfirmed && Boolean(input.sourceCitation?.trim()) && Boolean(input.triggerEvent?.trim()) && isOfficialGovPyUrl(input.sourceUrl ?? "")
      ? "user_confirmed_pending_official_check"
      : "no_comprobada",
    verificationNote: "El cálculo es orientativo. La fuente aportada no fue cotejada automáticamente; confirmar norma, fuero, tipo de plazo, acto inicial, notificación y calendario aplicable.",
  };
}
