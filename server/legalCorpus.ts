export type LegalStatus =
  | "vigente"
  | "modificada"
  | "derogada"
  | "jurisprudencia"
  | "proyecto";

export interface LegalCorpusItem {
  id: string;
  citation: string;
  title: string;
  area: string;
  year: string;
  status: LegalStatus;
  organ: string;
  statusNote?: string;
  summary: string;
  sourceLabel: string;
  sourceUrl: string;
}

export const PARAGUAY_LEGAL_CORPUS: LegalCorpusItem[] = [
  {
    id: "cn-1992-art-47",
    citation: "Constitución Nacional (1992), Art. 46 y 47",
    title: "De la igualdad de las personas y las garantías de la igualdad",
    area: "Constitucional",
    year: "1992",
    status: "vigente",
    organ: "Convención Nacional Constituyente / BACN",
    summary:
      "Todos los habitantes de la República son iguales en dignidad y derechos. No se admiten discriminaciones. El Estado garantizará igualdad para el acceso a la justicia, ante las leyes, en el acceso a las funciones públicas y en oportunidades laborales y sociales.",
    sourceLabel: "BACN Paraguay",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/952/constitucion-nacional",
  },
  {
    id: "cn-1992-art-134",
    citation: "Constitución Nacional (1992), Art. 134",
    title: "Del Amparo Constitucional",
    area: "Constitucional",
    year: "1992",
    status: "vigente",
    organ: "Convención Nacional Constituyente / BACN",
    summary:
      "Toda persona que por un acto u omisión manifiestamente ilegítimo de una autoridad o particular se considere lesionada gravemente, o en peligro inminente de serlo en derechos o garantías consagrados en la Constitución o la ley, y que por la urgencia no pueda remediarse por la vía ordinaria, puede promover amparo ante el magistrado competente.",
    sourceLabel: "BACN Paraguay",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/952/constitucion-nacional",
  },
  {
    id: "cn-1992-art-135",
    citation: "Constitución Nacional (1992), Art. 135",
    title: "Del Hábeas Data",
    area: "Constitucional",
    year: "1992",
    status: "vigente",
    organ: "Convención Nacional Constituyente / BACN",
    summary:
      "Toda persona puede acceder a la información y a los datos que sobre sí misma o sobre sus bienes obren en registros oficiales o privados de carácter público, así como conocer el uso que se haga de los mismos y su finalidad. Podrá solicitar la actualización, rectificación o destrucción de aquellos si fuesen erróneos o afectaran ilegítimamente sus derechos.",
    sourceLabel: "BACN Paraguay",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/952/constitucion-nacional",
  },
  {
    id: "cc-art-669",
    citation: "Código Civil (Ley N° 1183/85), Art. 669 y 715",
    title: "Libertad de contratación y fuerza obligatoria de los contratos",
    area: "Civil y Comercial",
    year: "1985",
    status: "modificada",
    organ: "Congreso Nacional / BACN",
    statusNote: "Texto base vigente con modificaciones posteriores en leyes especiales.",
    summary:
      "Los interesados pueden reglar libremente sus derechos mediante contratos observando las normas imperativas de la ley y, en particular, las buenas costumbres. Las convenciones hechas en los contratos forman para las partes una regla a la cual deben someterse como a la ley misma, y deben ser cumplidas de buena fe.",
    sourceLabel: "BACN Paraguay",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/2365/ley-n-1183-codigo-civil",
  },
  {
    id: "cc-art-803",
    citation: "Código Civil (Ley N° 1183/85), Art. 803 a 844",
    title: "De la locación de inmuebles y derechos del locador y locatario",
    area: "Civil y Comercial",
    year: "1985",
    status: "modificada",
    organ: "Congreso Nacional / BACN",
    statusNote: "Texto base vigente con modificaciones parciales; verificar plazo y proceso de desalojo.",
    summary:
      "Regula el contrato de alquiler o locación: plazo máximo legal, obligación del locador de entregar el bien en buen estado y mantener el goce pacífico, y obligación del locatario de pagar el alquiler convenido, conservar el inmueble conforme al uso acordado y restituirlo al vencimiento. Incluye causales de rescisión y desalojo.",
    sourceLabel: "BACN Paraguay",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/2365/ley-n-1183-codigo-civil",
  },
  {
    id: "cc-art-1833",
    citation: "Código Civil (Ley N° 1183/85), Art. 1833 a 1846",
    title: "Responsabilidad civil por hechos ilícitos y daño moral",
    area: "Civil y Comercial",
    year: "1985",
    status: "modificada",
    organ: "Congreso Nacional / BACN",
    summary:
      "El que comete un acto ilícito queda obligado a resarcir el daño. La reparación comprende el daño emergente, el lucro cesante y, en su caso, el daño moral cuando se vulneran derechos de la personalidad, honor, intimidad o integridad física. Regula responsabilidad objetiva por cosas riesgosas y dependientes.",
    sourceLabel: "BACN Paraguay",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/2365/ley-n-1183-codigo-civil",
  },
  {
    id: "cl-art-87",
    citation: "Código del Trabajo (Ley N° 213/93), Art. 87 y 88",
    title: "Del preaviso en contratos por tiempo indefinido",
    area: "Laboral",
    year: "1993",
    status: "modificada",
    organ: "Congreso Nacional / MTESS / BACN",
    statusNote: "Modificado parcialmente por la Ley N° 496/95 y normativa laboral complementaria.",
    summary:
      "Cuando no se ha fijado plazo, ninguna parte puede terminarlo sin preaviso: 30 días hasta 1 año de servicio; 45 días de 1 a 5 años; 60 días de 5 a 10 años; y 90 días con más de 10 años de antigüedad. La omisión genera obligación de abonar la indemnización sustitutiva equivalente al salario correspondiente.",
    sourceLabel: "BACN Paraguay",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/2608/ley-n-213-codigo-del-trabajo",
  },
  {
    id: "cl-art-91",
    citation: "Código del Trabajo (Ley N° 213/93), Art. 91",
    title: "Indemnización por despido injustificado",
    area: "Laboral",
    year: "1993",
    status: "modificada",
    organ: "Congreso Nacional / MTESS / BACN",
    summary:
      "En caso de despido sin causa justificada dispuesto por el empleador, corresponde una indemnización equivalente a quince (15) salarios diarios por cada año de servicio o fracción superior a seis meses. La base de cálculo toma el promedio de salarios percibidos en los últimos seis meses.",
    sourceLabel: "BACN Paraguay",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/2608/ley-n-213-codigo-del-trabajo",
  },
  {
    id: "cl-art-218",
    citation: "Código del Trabajo (Ley N° 213/93), Art. 218 y 243",
    title: "Vacaciones anuales remuneradas y aguinaldo anual",
    area: "Laboral",
    year: "1993",
    status: "modificada",
    organ: "Congreso Nacional / MTESS / BACN",
    summary:
      "Todo trabajador tiene derecho a vacaciones remuneradas: 12 días hábiles hasta 5 años, 18 días hábiles de 5 a 10 años, y 30 días hábiles con más de 10 años. El aguinaldo (Art. 243) equivale a la doceava parte de todas las remuneraciones devengadas durante el año calendario, abonable antes del 31 de diciembre.",
    sourceLabel: "BACN Paraguay",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/2608/ley-n-213-codigo-del-trabajo",
  },
  {
    id: "cl-art-94",
    citation: "Código del Trabajo (Ley N° 213/93), Art. 94 y 96",
    title: "Estabilidad laboral especial a los diez años de servicio",
    area: "Laboral",
    year: "1993",
    status: "modificada",
    organ: "Congreso Nacional / MTESS / BACN",
    summary:
      "El trabajador que cumpla diez años ininterrumpidos de servicio con el mismo empleador adquiere estabilidad laboral. No puede ser despedido sino por causa justificada legalmente comprobada en juicio previo; de lo contrario corresponde la reincorporación o indemnización doble conforme al Art. 97.",
    sourceLabel: "BACN Paraguay",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/2608/ley-n-213-codigo-del-trabajo",
  },
  {
    id: "cpc-art-145",
    citation: "Código Procesal Civil (Ley N° 1337/88), Art. 145 a 150",
    title: "Cómputo de plazos procesales e improrrogabilidad",
    area: "Procesal Civil",
    year: "1988",
    status: "modificada",
    organ: "Congreso Nacional / CSJ / BACN",
    statusNote: "Incluye plazo de gracia hasta las 9:00 hs del día hábil siguiente (Art. 150).",
    summary:
      "Los plazos legales y judiciales son perentorios e improrrogables para las partes. En los plazos señalados por días no se cuentan los días inhábiles (fines de semana y feriados judiciales). Los plazos comienzan a correr desde el día siguiente hábil a la notificación, con plazo de gracia hasta las 9:00 hs del día siguiente al vencimiento (Art. 150).",
    sourceLabel: "CSJ / BACN",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/2437/ley-n-1337-codigo-procesal-civil",
  },
  {
    id: "cp-art-187",
    citation: "Código Penal (Ley N° 1160/97), Art. 187 y 192",
    title: "Estafa, lesión de confianza y delitos patrimoniales",
    area: "Penal",
    year: "1997",
    status: "modificada",
    organ: "Congreso Nacional / BACN",
    statusNote: "Reformado por la Ley N° 3440/2008 y leyes penales posteriores.",
    summary:
      "Tipifica la estafa (Art. 187) como el perjuicio patrimonial causado mediante error inducido por afirmación falsa sobre hechos o disimulación de hechos verdaderos. La lesión de confianza (Art. 192) sanciona a quien, teniendo obligación legal o contractual de proteger un interés patrimonial ajeno, causa perjuicio a su titular.",
    sourceLabel: "BACN Paraguay",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/3417/ley-n-1160-codigo-penal",
  },
  {
    id: "ley-6446-bf",
    citation: "Ley N° 6446/2019",
    title: "Registro Administrativo de Personas y Estructuras Jurídicas y de Beneficiarios Finales",
    area: "Societario y Compliance",
    year: "2019",
    status: "vigente",
    organ: "MEF (ex Ministerio de Hacienda) / BACN",
    statusNote: "Obligación de reporte societario y transparencia fiscal; no confundir con la Ley N° 6480/2020 (EAS).",
    summary:
      "Crea el Registro Administrativo de Personas y Estructuras Jurídicas y el Registro Administrativo de Beneficiarios Finales del Paraguay. Obliga a sociedades, asociaciones, fideicomisos y demás estructuras jurídicas a identificar, actualizar y reportar a las personas físicas que ejercen propiedad o control final.",
    sourceLabel: "BACN Paraguay",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/9112/ley-n-6446-crea-el-registro-administrativo-de-personas-y-estructuras-juridicas-y-el-registro-administrativo-de-beneficiarios-finales-del-paraguay",
  },
  {
    id: "ley-6480-eas",
    citation: "Ley N° 6480/2020",
    title: "Que crea la Empresa por Acciones Simplificadas (EAS)",
    area: "Societario",
    year: "2020",
    status: "vigente",
    organ: "MIC / SUACE / BACN",
    statusNote: "Promulgada el 08/01/2020 y publicada el 13/01/2020. Trámite digital a través del SUACE.",
    summary:
      "Crea la Empresa por Acciones Simplificadas (EAS), tipo societario comercial que puede constituirse por una o más personas físicas o jurídicas mediante trámite digital en el Sistema Unificado de Atención Empresarial (SUACE). Limita la responsabilidad de los socios al monto de sus aportes; una EAS unipersonal no puede constituir ni participar en otra EAS unipersonal.",
    sourceLabel: "BACN Paraguay",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/9100/ley-n-6480-crea-la-empresa-por-acciones-simplificadas-eas",
  },
  {
    id: "ley-6380-tributaria",
    citation: "Ley N° 6380/2019",
    title: "Modernización y Simplificación del Sistema Tributario Nacional",
    area: "Tributario",
    year: "2019",
    status: "modificada",
    organ: "DNIT / MEF / BACN",
    statusNote: "Autoridad de aplicación unificada en la DNIT desde la Ley N° 7143/2023.",
    summary:
      "Establece la estructura tributaria vigente fiscalizada por la DNIT: Impuesto a la Renta Empresarial (IRE 10%), Impuesto a los Dividendos y Utilidades (IDU 8% residentes / 15% no residentes), Impuesto a la Renta Personal (IRP) e Impuesto al Valor Agregado (IVA 10% general, 5% reducido). Incluye reglas de precios de transferencia.",
    sourceLabel: "DNIT / BACN",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/8956/ley-n-6380-de-modernizacion-y-simplificacion-del-sistema-tributario-nacional",
  },
  {
    id: "ley-7143-dnit",
    citation: "Ley N° 7143/2023",
    title: "Que crea la Dirección Nacional de Ingresos Tributarios (DNIT)",
    area: "Tributario y Aduanero",
    year: "2023",
    status: "vigente",
    organ: "DNIT / BACN",
    statusNote: "Fusiona la ex SET y la ex Dirección Nacional de Aduanas (DNA) en un ente autárquico y autónomo.",
    summary:
      "Crea la Dirección Nacional de Ingresos Tributarios (DNIT) como persona jurídica de derecho público autárquica y autónoma, unificando las competencias de tributos internos (ex SET) y aduaneros (ex DNA), interpretación administrativa tributaria, fiscalización y represión del contrabando.",
    sourceLabel: "DNIT Paraguay",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/12282/ley-n-7143-que-crea-la-direccion-nacional-de-ingresos-tributarios",
  },
  {
    id: "ley-7021-dnct",
    citation: "Ley N° 7021/2022",
    title: "De Suministro y Contrataciones Públicas",
    area: "Administrativo",
    year: "2022",
    status: "vigente",
    organ: "DNCP / BACN",
    statusNote: "Deroga la anterior Ley N° 2051/2003 de Contrataciones Públicas.",
    summary:
      "Regula todo el ciclo de compras públicas en Paraguay bajo la rectoría de la DNCP: planificación, selección de proveedores, licitación pública nacional e internacional, adjudicación, ejecución contractual, protestas, sanciones e impugnaciones administrativas.",
    sourceLabel: "DNCP / BACN",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/11270/ley-n-7021-de-suministro-y-contrataciones-publicas",
  },
  {
    id: "ley-1334-consumidor",
    citation: "Ley N° 1334/1998",
    title: "De Defensa del Consumidor y del Usuario",
    area: "Consumidor",
    year: "1998",
    status: "modificada",
    organ: "SEDECO / BACN",
    statusNote: "Verificar modificaciones y resoluciones reglamentarias de SEDECO.",
    summary:
      "Establece derechos básicos de consumidores y usuarios en Paraguay (SEDECO): información clara y veraz, protección contra publicidad engañosa y cláusulas abusivas en contratos de adhesión, garantía legal de bienes y servicios, y obligación de exhibir precios totales en guaraníes.",
    sourceLabel: "BACN Paraguay",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/2315/ley-n-1334-de-defensa-del-consumidor-y-del-usuario",
  },
  {
    id: "ley-1680-ninez",
    citation: "Ley N° 1680/2001",
    title: "Código de la Niñez y la Adolescencia",
    area: "Familia y Niñez",
    year: "2001",
    status: "modificada",
    organ: "Congreso Nacional / CSJ / BACN",
    summary:
      "Consagra el principio rector del interés superior del niño y adolescente, la patria potestad, régimen de convivencia y relacionamiento, asistencia alimenticia obligatoria, autorizaciones para viajar al exterior, medidas de protección y jurisdicción especializada de la Niñez y Adolescencia.",
    sourceLabel: "BACN Paraguay",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/5261/ley-n-1680-codigo-de-la-ninez-y-la-adolescencia",
  },
  {
    id: "ley-6534-datos",
    citation: "Ley N° 6534/2020",
    title: "De Protección de Datos Personales Crediticios",
    area: "Datos y Compliance",
    year: "2020",
    status: "vigente",
    organ: "BCP / SEDECO / BACN",
    summary:
      "Regula la recolección, conservación y divulgación de información crediticia en Paraguay (burós de crédito). Exige consentimiento informado del titular, prohíbe discriminación laboral basada en deudas canceladas o de baja cuantía y establece plazos máximos de permanencia de registros morosos.",
    sourceLabel: "BACN Paraguay",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/9243/ley-n-6534-de-proteccion-de-datos-personales-crediticios",
  },
  {
    id: "ley-5777-mujeres",
    citation: "Ley N° 5777/2016",
    title: "De Protección Integral a las Mujeres contra toda forma de Violencia",
    area: "Penal y Familia",
    year: "2016",
    status: "vigente",
    organ: "Ministerio de la Mujer / CSJ / BACN",
    summary:
      "Establece políticas, medidas de protección urgente (restricción de acercamiento, exclusión del hogar) y tipos penales específicos como el feminicidio, además de mecanismos de atención interinstitucional ante violencia física, psicológica, sexual, económica y patrimonial.",
    sourceLabel: "BACN Paraguay",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/8357/ley-n-5777-de-proteccion-integral-a-las-mujeres-contra-toda-forma-de-violencia",
  },
  {
    id: "ley-6822-confianza",
    citation: "Ley N° 6822/2021",
    title: "De Servicios de Confianza, Documento Electrónico y Documentos Transmisibles",
    area: "Derecho Digital",
    year: "2021",
    status: "vigente",
    organ: "MIC / BACN",
    statusNote: "Deroga expresamente la Ley N° 4017/2010 y su modificatoria la Ley N° 4610/2012.",
    summary:
      "Reconoce la eficacia jurídica equivalente de los documentos electrónicos, firma electrónica simple y firma electrónica cualificada en Paraguay, además del sello electrónico, sello de tiempo, entrega electrónica certificada y los servicios de confianza para contratos comerciales, trámites judiciales y facturación electrónica (SIFEN).",
    sourceLabel: "BACN Paraguay",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/10037/ley-n-6822-de-los-servicios-de-confianza-para-las-transacciones-electronicas-del-documento-electronico-y-los-documentos-transmisibles-electronicos",
  },
  {
    id: "ley-4017-firma",
    citation: "Ley N° 4017/2010",
    title: "Validez Jurídica de la Firma Electrónica y Firma Digital (referencia histórica)",
    area: "Derecho Digital",
    year: "2010",
    status: "derogada",
    organ: "Congreso Nacional / BACN",
    statusNote: "DEROGADA expresamente por la Ley N° 6822/2021. No aplicar como norma vigente.",
    summary:
      "Antigua ley paraguaya sobre firma electrónica, firma digital, mensajes de datos y expediente electrónico (modificada por la Ley N° 4610/2012). Actualmente se encuentra derogada por la Ley N° 6822/2021; se conserva solo como referencia histórica y doctrinal.",
    sourceLabel: "BACN Paraguay",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/3550/ley-n-4017-de-validez-juridica-de-la-firma-electronica-la-firma-digital-los-mensajes-de-datos-y-el-expediente-electronico",
  },

  {
    id: "ley-7544-feriados",
    citation: "Ley N° 7544/2025, arts. 1 a 9",
    title: "Feriados nacionales, feriados móviles y facultad de establecer feriados adicionales",
    area: "Derecho Público y Procesal",
    year: "2025",
    status: "vigente",
    organ: "Congreso Nacional / Poder Ejecutivo / BACN",
    statusNote: "Deroga expresamente las Leyes N° 08/90, 715/1995, 1601/2000, 1723/2001 y 4531/2011. Los feriados móviles requieren decreto anual de traslado; los asuetos son días hábiles salvo vencimiento de plazo.",
    summary:
      "Determina los feriados nacionales anuales, distingue feriados móviles de fechas fijas, autoriza al Poder Ejecutivo a trasladar por decreto los feriados móviles a lunes y a fijar hasta tres feriados adicionales por año. Regula asuetos y dispone su tratamiento para vencimientos de plazos. Para el cómputo de un año concreto debe verificarse el decreto anual de traslado y los feriados adicionales.",
    sourceLabel: "BACN Paraguay",
    sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/12908/ley-n-75442025--que-determina-los-feriados-nacionales-de-la-repblica-del-paraguay-se-establecen-los-feriados-mviles-y-se-faculta-al-poder-ejecutivo-a-instituir-otros-feriados-en-situaciones-especiales",
  },
  {
    id: "decreto-6225-salario-2026",
    citation: "Decreto N° 6.225/2026 y Resolución MTESS N° 670/2026",
    title: "Reajuste de salarios y jornales mínimos del sector privado desde el 1 de julio de 2026",
    area: "Laboral",
    year: "2026",
    status: "vigente",
    organ: "Poder Ejecutivo / MTESS",
    statusNote: "Reajuste general del 5%. Actividades diversas no especificadas: G. 3.044.000 mensuales y G. 117.077 jornal mínimo. Las actividades especificadas tienen tablas propias en la Resolución MTESS N° 670/2026.",
    summary:
      "El Decreto N° 6.225/2026 dispuso un reajuste del 5% de los sueldos y jornales mínimos del sector privado con vigencia desde el 1 de julio de 2026. La Resolución MTESS N° 670/2026 reglamenta valores por actividad y modalidad. No aplicar el valor general a actividades con salario mínimo diferenciado sin revisar la tabla oficial correspondiente.",
    sourceLabel: "MTESS Paraguay",
    sourceUrl: "https://www.mtess.gov.py/?p=36371",
  },
  {
    id: "acordada-1870-feria-2027",
    citation: "Acordada CSJ N° 1870/2026",
    title: "Nómina de magistrados que prestarán servicios durante la Feria Judicial 2027",
    area: "Organización Judicial",
    year: "2026",
    status: "vigente",
    organ: "Corte Suprema de Justicia / Poder Judicial",
    statusNote: "Disposición operativa para la Feria Judicial de enero de 2027. Se dicta en el marco de los arts. 362 y 363 de la Ley N° 879/1981 y la Acordada N° 1679/2022. No sustituye las reglas procesales sobre habilitación de días y horas.",
    summary:
      "Aprueba la nómina de magistrados y servicios judiciales que atenderán durante la Feria Judicial 2027. El receso judicial comprende enero; continúan los servicios y órganos de turno determinados por la Corte. Para identificar el juzgado o magistrado de turno debe consultarse la nómina oficial completa y sus eventuales actualizaciones.",
    sourceLabel: "Poder Judicial / CSJ",
    sourceUrl: "https://www.pj.gov.py/descargar/ID1-91_acordada_1870.pdf",
  },
];
