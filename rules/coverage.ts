import type { Binding, Icon, Result, Service, Tariff } from "../schemas/index.ts";
import { resolveInheritance } from "./inheritance.ts";
import { findServiceRecord } from "./loader.ts";
import { type LoadedRecord, parseFlexibleTimestamp, type RegistryCatalog } from "./types.ts";

export interface CoverageFraction {
  numerator: number;
  denominator: number;
  /** `"N/A"` whenever `denominator === 0` — NEVER `"100%"` from `0/0` (T26)! */
  percentage: string;
  pending: number;
}

export interface LabCoverageReport {
  lab: string;
  group: string;
  baselineDate: string;
  manifestFile: string;
  officialCatalogUrls: string[];
  models: CoverageFraction & {
    excluded: number;
    aliasOfCovered: number;
    retiredHistorical: number;
    bilingualVerified: number;
    missingOrInvalidBilingual: string[];
  };
  pricing: CoverageFraction & {
    inquiryOnly: number;
    unpriced: number;
    excluded: number;
    missingQuoteGaps: string[];
  };
  releasePrecision: {
    datetime: number;
    date: number;
    yearMonth: number;
    year: number;
    pending: number;
    atLeastDate: CoverageFraction;
  };
  callBindings: {
    verified: number;
    modelOnly: number;
    undisclosed: number;
    unverified: number;
    disputed: number;
    verifiedCoverage: CoverageFraction;
  };
  inheritance: {
    inheritingModels: number;
    driftReviewRequired: number;
    driftModelIds: string[];
  };
  benchmarks: {
    totalResults: number;
    completeConditionResults: number;
    conditionCoverage: CoverageFraction;
  };
  icons: {
    official: number;
    derived: number;
    fallback: number;
    restricted: number;
    missing: number;
    coverage: CoverageFraction;
  };
  pendingItems: Array<{
    kind: string;
    subject: string;
    reason: string;
  }>;
}

export interface RegistryCoverageReport {
  labs: LabCoverageReport[];
  summary: {
    labCount: number;
    models: CoverageFraction;
    pricing: CoverageFraction;
    pricingInquiryOnly: number;
    pricingUnpriced: number;
    icons: CoverageFraction;
  };
}

/**
 * Format numerator/denominator fraction cleanly.
 * CRITICAL (Spec §10.1 & T26): `0 / 0` MUST return `"N/A"`, NEVER `"100%"`!
 */
export function formatCoverageFraction(
  numerator: number,
  denominator: number,
  pending = Math.max(0, denominator - numerator),
): CoverageFraction {
  if (denominator === 0) {
    return { numerator: 0, denominator: 0, percentage: "N/A", pending };
  }
  const pct = Number(((numerator / denominator) * 100).toFixed(1));
  return {
    numerator,
    denominator,
    percentage: `${pct}%`,
    pending,
  };
}

function hasValidBilingualDescription(desc: Record<string, string> | undefined): boolean {
  if (!desc) return false;
  const zh = desc["zh-CN"]?.trim() ?? "";
  const en = desc.en?.trim() ?? "";
  return zh.length > 0 && en.length > 0 && zh !== en;
}

const ISO_CURRENCY_RE = /\b(USD|CNY|EUR|GBP|JPY|SGD|HKD|KRW|INR|AUD|CAD)\b/g;

/**
 * Extract all distinct explicit ISO 4217 currency tokens mentioned in a coverage pricing unit label
 * (e.g. "Qwen3-VL-Plus Global (CNY + USD whole_request)" -> ["CNY", "USD"]).
 */
export function extractMentionedCurrencies(unitLabel: string): string[] {
  const seen = new Set<string>();
  const currencies: string[] = [];
  for (const m of unitLabel.matchAll(ISO_CURRENCY_RE)) {
    const ccy = m[1]!;
    if (!seen.has(ccy)) {
      seen.add(ccy);
      currencies.push(ccy);
    }
  }
  return currencies;
}

function isApplicablePublicQuote(quote: Tariff["quotes"][string] | undefined): boolean {
  if (!quote) {
    return false;
  }
  const status = quote.pricingStatus;
  if (status === "inquiry_only" || status === "not_applicable" || status === "unknown") {
    return false;
  }
  if (status === "free") {
    return true;
  }
  const hasCharges = quote.charges !== undefined && Object.keys(quote.charges).length > 0;
  const hasPeak = quote.peak !== undefined && Object.keys(quote.peak).length > 0;
  const hasOffPeak = quote.offPeak !== undefined && Object.keys(quote.offPeak).length > 0;
  const hasTables = quote.rateTables !== undefined && Object.keys(quote.rateTables).length > 0;
  const hasRules = quote.rules !== undefined && Object.keys(quote.rules).length > 0;
  return hasCharges || hasPeak || hasOffPeak || hasTables || hasRules;
}

/**
 * Compute per-lab and global coverage metrics from `coverage/<ns>/<key>.jsonc` manifests + live catalog (Spec §10, T26).
 */
export function computeCoverageReport(catalog: RegistryCatalog): RegistryCoverageReport {
  const labs: LabCoverageReport[] = [];

  const sortedManifests = [...catalog.coverages.values()].sort((a, b) =>
    a.data.lab.localeCompare(b.data.lab),
  );

  // Pre-index catalog maps once in O(N) to avoid O(coverages * catalogSize) linear scans.
  const serviceRecCache = new Map<string, LoadedRecord<Service> | undefined>();
  const resolveSvcRec = (ref: string): LoadedRecord<Service> | undefined => {
    if (serviceRecCache.has(ref)) return serviceRecCache.get(ref);
    const rec = findServiceRecord(catalog, ref);
    serviceRecCache.set(ref, rec);
    return rec;
  };
  const resolveSvcId = (ref: string): string => resolveSvcRec(ref)?.id ?? ref;

  const modelsByLab = new Map<string, string[]>();
  for (const [mId, mRec] of catalog.models.entries()) {
    const famPub = catalog.families.get(mRec.data.family)?.data.publisher;
    const directPub = mRec.data.publisher;
    if (directPub) {
      let list = modelsByLab.get(directPub);
      if (!list) {
        list = [];
        modelsByLab.set(directPub, list);
      }
      list.push(mId);
    }
    if (famPub && famPub !== directPub) {
      let list = modelsByLab.get(famPub);
      if (!list) {
        list = [];
        modelsByLab.set(famPub, list);
      }
      list.push(mId);
    }
  }

  const tariffsBySvc = new Map<string, LoadedRecord<Tariff>[]>();
  const tariffsByOffer = new Map<string, LoadedRecord<Tariff>[]>();
  const tariffsBySvcOffer = new Map<string, LoadedRecord<Tariff>[]>();
  const pushMap = <K, V>(map: Map<K, V[]>, key: K, val: V): void => {
    let list = map.get(key);
    if (!list) {
      list = [];
      map.set(key, list);
    }
    list.push(val);
  };
  for (const t of catalog.tariffs.values()) {
    const tSvc = t.data.service ? resolveSvcId(t.data.service) : t.parentId;
    if (tSvc) {
      pushMap(tariffsBySvc, tSvc, t);
    }
    pushMap(tariffsByOffer, t.data.offer, t);
    if (t.localKey && t.localKey !== t.data.offer) {
      pushMap(tariffsByOffer, t.localKey, t);
    }
    if (tSvc) {
      pushMap(tariffsBySvcOffer, `${tSvc}\0${t.data.offer}`, t);
      if (t.localKey && t.localKey !== t.data.offer) {
        pushMap(tariffsBySvcOffer, `${tSvc}\0${t.localKey}`, t);
      }
    }
  }

  const bindingsByModel = new Map<string, LoadedRecord<Binding>[]>();
  const bindingsByOrg = new Map<string, LoadedRecord<Binding>[]>();
  for (const bRec of catalog.bindings.values()) {
    const target = bRec.data.target;
    const baseModel = target?.includes("#snapshots/")
      ? target.slice(0, target.indexOf("#snapshots/"))
      : target;
    if (baseModel) {
      pushMap(bindingsByModel, baseModel, bRec);
    }
    const svc = bRec.data.service
      ? resolveSvcRec(bRec.data.service)
      : bRec.parentId
        ? catalog.services.get(bRec.parentId)
        : undefined;
    const op = svc?.data.operator;
    const seller = svc?.data.seller;
    if (op) pushMap(bindingsByOrg, op, bRec);
    if (seller && seller !== op) pushMap(bindingsByOrg, seller, bRec);
  }

  const resultsByModel = new Map<string, LoadedRecord<Result>[]>();
  for (const resRec of catalog.results.values()) {
    pushMap(resultsByModel, resRec.data.target.model, resRec);
  }

  const providersByOrg = new Map<string, string[]>();
  for (const [pId, pRec] of catalog.providers.entries()) {
    const op = pRec.data.operator;
    const owner = pRec.data.brandOwner;
    if (op) pushMap(providersByOrg, op, pId);
    if (owner && owner !== op) pushMap(providersByOrg, owner, pId);
  }

  const iconsByParent = new Map<string, LoadedRecord<Icon>[]>();
  for (const ic of catalog.icons.values()) {
    if (ic.parentId) {
      pushMap(iconsByParent, ic.parentId, ic);
    }
  }

  let totalModelNum = 0;
  let totalModelDen = 0;
  let totalModelPend = 0;
  let totalPriceNum = 0;
  let totalPriceDen = 0;
  let totalPricePend = 0;
  let totalPriceInquiry = 0;
  let totalPriceUnpriced = 0;
  let totalIconNum = 0;
  let totalIconDen = 0;

  for (const covRec of sortedManifests) {
    const cov = covRec.data;
    const labOrgId = cov.lab;

    // --- 1. Models coverage (separating excluded / alias_of_covered / retired_historical, verifying zh-CN + en!) ---
    let modelCovered = 0;
    let modelPending = 0;
    let modelExcluded = 0;
    let modelAlias = 0;
    let modelRetiredHist = 0;
    let bilingualVerified = 0;
    const missingOrInvalidBilingual: string[] = [];
    const labModelIds = new Set<string>();

    for (const entry of cov.models) {
      if (entry.status === "excluded") {
        modelExcluded += 1;
        continue;
      }
      if (entry.status === "alias_of_covered") {
        modelAlias += 1;
        continue;
      }
      if (entry.status === "retired_historical") {
        modelRetiredHist += 1;
        continue;
      }
      if (entry.status === "pending") {
        modelPending += 1;
        continue;
      }
      // status === "covered"
      const mRec = entry.modelRef ? catalog.models.get(entry.modelRef) : undefined;
      if (!mRec) {
        modelPending += 1;
        missingOrInvalidBilingual.push(
          `${entry.officialName} (missing modelRef ${entry.modelRef ?? "none"})`,
        );
        continue;
      }
      labModelIds.add(mRec.id);
      if (hasValidBilingualDescription(mRec.data.description)) {
        bilingualVerified += 1;
        modelCovered += 1;
      } else {
        modelPending += 1;
        missingOrInvalidBilingual.push(`${mRec.id} (missing/invalid zh-CN or en description)`);
      }
    }

    // Also include live models published by this lab (for release precision / inheritance metrics)
    for (const mId of modelsByLab.get(labOrgId) ?? []) {
      labModelIds.add(mId);
    }

    const modelDen = modelCovered + modelPending;
    const modelsFrac = formatCoverageFraction(modelCovered, modelDen, modelPending);

    // --- 2. Pricing coverage (separating inquiry_only & unpriced; verifying tariffs & currency quotes exist — T26!) ---
    let priceCovered = 0;
    let pricePending = 0;
    let priceInquiryOnly = 0;
    let priceUnpriced = 0;
    let priceExcluded = 0;
    const missingQuoteGaps: string[] = [];

    for (const pu of cov.pricingUnits) {
      if (pu.status === "excluded") {
        priceExcluded += 1;
        continue;
      }
      if (pu.status === "inquiry_only") {
        priceInquiryOnly += 1;
        continue;
      }
      if (pu.status === "unpriced") {
        priceUnpriced += 1;
        continue;
      }
      if (pu.status === "pending") {
        pricePending += 1;
        missingQuoteGaps.push(`${pu.unit}: ${pu.reason ?? "pending"}`);
        continue;
      }
      // status === "covered": cross-check against live catalog tariffs when serviceRef/tariffOffer is given
      let tariffVerified = true;
      if (pu.serviceRef || pu.tariffOffer) {
        const normSvc = pu.serviceRef ? resolveSvcId(pu.serviceRef) : undefined;
        const matchingTariffs =
          normSvc && pu.tariffOffer
            ? (tariffsBySvcOffer.get(`${normSvc}\0${pu.tariffOffer}`) ?? [])
            : normSvc
              ? (tariffsBySvc.get(normSvc) ?? [])
              : pu.tariffOffer
                ? (tariffsByOffer.get(pu.tariffOffer) ?? [])
                : [];

        if (matchingTariffs.length === 0) {
          tariffVerified = false;
          missingQuoteGaps.push(
            `${pu.unit}: no matching tariff found for service=${pu.serviceRef ?? "*"} offer=${pu.tariffOffer ?? "*"}`,
          );
        } else {
          const explicitCurrencies = (pu as { currencies?: readonly string[] }).currencies;
          const expectedCurrencies =
            Array.isArray(explicitCurrencies) && explicitCurrencies.length > 0
              ? [...new Set(explicitCurrencies)]
              : extractMentionedCurrencies(pu.unit);
          if (expectedCurrencies.length > 0) {
            const missingCurrencies = expectedCurrencies.filter(
              (ccy) => !matchingTariffs.some((t) => isApplicablePublicQuote(t.data.quotes[ccy])),
            );
            if (missingCurrencies.length > 0) {
              tariffVerified = false;
              missingQuoteGaps.push(
                `${pu.unit}: missing public ${missingCurrencies.join(", ")} quote(s) in tariff`,
              );
            }
          } else {
            const hasAnyPublicQuote = matchingTariffs.some((t) =>
              Object.values(t.data.quotes).some((q) => isApplicablePublicQuote(q)),
            );
            if (!hasAnyPublicQuote) {
              tariffVerified = false;
              missingQuoteGaps.push(`${pu.unit}: matching tariff has no applicable public quote`);
            }
          }
        }
      }

      if (tariffVerified) {
        priceCovered += 1;
      } else {
        pricePending += 1;
      }
    }

    const priceDen = priceCovered + pricePending;
    const pricingFrac = formatCoverageFraction(priceCovered, priceDen, pricePending);

    // --- 3. Release date precision across lab models ---
    let dtCount = 0;
    let dateCount = 0;
    let ymCount = 0;
    let yCount = 0;
    let relPending = 0;
    for (const mId of labModelIds) {
      const m = catalog.models.get(mId)?.data;
      if (!m) continue;
      if (!m.release.date || m.release.dateStatus === "pending") {
        relPending += 1;
        continue;
      }
      const p = parseFlexibleTimestamp(m.release.date);
      if (!p) relPending += 1;
      else if (p.precision === "datetime") dtCount += 1;
      else if (p.precision === "date") dateCount += 1;
      else if (p.precision === "year_month") ymCount += 1;
      else yCount += 1;
    }
    const totalRel = dtCount + dateCount + ymCount + yCount + relPending;
    const atLeastDate = formatCoverageFraction(
      dtCount + dateCount,
      totalRel,
      totalRel - (dtCount + dateCount),
    );

    // --- 4. Call bindings coverage for lab models ---
    let bVerified = 0;
    let bModelOnly = 0;
    let bUndisclosed = 0;
    let bUnverified = 0;
    let bDisputed = 0;
    const labBindings = new Set<LoadedRecord<Binding>>();
    for (const mId of labModelIds) {
      for (const bRec of bindingsByModel.get(mId) ?? []) {
        labBindings.add(bRec);
      }
    }
    for (const bRec of bindingsByOrg.get(labOrgId) ?? []) {
      labBindings.add(bRec);
    }
    for (const bRec of labBindings) {
      switch (bRec.data.targetState) {
        case "verified":
          bVerified += 1;
          break;
        case "model_only":
          bModelOnly += 1;
          break;
        case "undisclosed":
          bUndisclosed += 1;
          break;
        case "unverified":
          bUnverified += 1;
          break;
        case "disputed":
          bDisputed += 1;
          break;
      }
    }
    const totalBindings = bVerified + bModelOnly + bUndisclosed + bUnverified + bDisputed;
    const verifiedBindingFrac = formatCoverageFraction(
      bVerified + bModelOnly,
      totalBindings,
      bUndisclosed + bUnverified + bDisputed,
    );

    // --- 5. Inheritance pending / drift ---
    let inheritingModels = 0;
    const driftModelIds: string[] = [];
    for (const mId of labModelIds) {
      const m = catalog.models.get(mId)?.data;
      if (!m?.inherits) continue;
      inheritingModels += 1;
      const res = resolveInheritance(catalog, mId);
      if (res.driftWarnings.length > 0) {
        driftModelIds.push(mId);
      }
    }

    // --- 6. Benchmark condition completeness ---
    let totalResults = 0;
    let completeConditionResults = 0;
    for (const mId of labModelIds) {
      for (const resRec of resultsByModel.get(mId) ?? []) {
        totalResults += 1;
        const cfg = resRec.data.config;
        const hasConfig = Object.keys(cfg).length > 0;
        if (hasConfig && resRec.data.executor && resRec.data.reporter && resRec.data.observedAt) {
          completeConditionResults += 1;
        }
      }
    }
    const benchFrac = formatCoverageFraction(
      completeConditionResults,
      totalResults,
      totalResults - completeConditionResults,
    );

    // --- 7. SVG icon coverage across lab org + lab providers ---
    const iconTargets = new Set<string>();
    if (catalog.orgs.has(labOrgId)) {
      iconTargets.add(labOrgId);
    }
    const labParentOrgId = catalog.orgs.get(labOrgId)?.data.parentOrg;
    for (const pId of providersByOrg.get(labOrgId) ?? []) {
      iconTargets.add(pId);
    }
    if (labParentOrgId !== undefined) {
      for (const pId of providersByOrg.get(labParentOrgId) ?? []) {
        iconTargets.add(pId);
      }
    }

    let iconOfficial = 0;
    let iconDerived = 0;
    let iconFallback = 0;
    let iconRestricted = 0;
    let iconMissing = 0;

    for (const targetId of iconTargets) {
      const targetIcons = iconsByParent.get(targetId) ?? [];
      if (targetIcons.length === 0) {
        // Check provider iconFallbackOrg
        const prov = catalog.providers.get(targetId)?.data;
        if (prov?.iconFallbackOrg) {
          const fallbackIcons = iconsByParent.get(prov.iconFallbackOrg) ?? [];
          if (fallbackIcons.length > 0) {
            const hasRedistributableFallback = fallbackIcons.some(
              (ic) => ic.data.redistribution !== "linkOnly" && ic.data.redistribution !== "pending",
            );
            if (hasRedistributableFallback) {
              iconFallback += 1;
            } else {
              iconRestricted += 1;
            }
            continue;
          }
        }
        iconMissing += 1;
        continue;
      }
      const redistributable = targetIcons.filter(
        (ic) => ic.data.redistribution !== "linkOnly" && ic.data.redistribution !== "pending",
      );
      if (redistributable.length === 0) {
        iconRestricted += 1;
      } else if (redistributable.some((ic) => ic.data.origin === "official")) {
        iconOfficial += 1;
      } else if (
        redistributable.some(
          (ic) => ic.data.origin === "derived" || ic.data.origin === "authorized_redrawn",
        )
      ) {
        iconDerived += 1;
      } else {
        iconFallback += 1;
      }
    }
    const iconCovered = iconOfficial + iconDerived + iconFallback;
    const iconDen = iconTargets.size;
    const iconFrac = formatCoverageFraction(iconCovered, iconDen, iconMissing + iconRestricted);

    // --- Combine pendingItems ---
    const pendingItems = (cov.pendingItems ?? []).map((p) => ({
      kind: p.kind,
      subject: p.subject,
      reason: p.reason,
    }));

    labs.push({
      lab: labOrgId,
      group: cov.group,
      baselineDate: cov.baselineDate,
      manifestFile: covRec.file,
      officialCatalogUrls: cov.officialCatalogs.map((c) => c.url),
      models: {
        ...modelsFrac,
        excluded: modelExcluded,
        aliasOfCovered: modelAlias,
        retiredHistorical: modelRetiredHist,
        bilingualVerified,
        missingOrInvalidBilingual,
      },
      pricing: {
        ...pricingFrac,
        inquiryOnly: priceInquiryOnly,
        unpriced: priceUnpriced,
        excluded: priceExcluded,
        missingQuoteGaps,
      },
      releasePrecision: {
        datetime: dtCount,
        date: dateCount,
        yearMonth: ymCount,
        year: yCount,
        pending: relPending,
        atLeastDate,
      },
      callBindings: {
        verified: bVerified,
        modelOnly: bModelOnly,
        undisclosed: bUndisclosed,
        unverified: bUnverified,
        disputed: bDisputed,
        verifiedCoverage: verifiedBindingFrac,
      },
      inheritance: {
        inheritingModels,
        driftReviewRequired: driftModelIds.length,
        driftModelIds,
      },
      benchmarks: {
        totalResults,
        completeConditionResults,
        conditionCoverage: benchFrac,
      },
      icons: {
        official: iconOfficial,
        derived: iconDerived,
        fallback: iconFallback,
        restricted: iconRestricted,
        missing: iconMissing,
        coverage: iconFrac,
      },
      pendingItems,
    });

    totalModelNum += modelsFrac.numerator;
    totalModelDen += modelsFrac.denominator;
    totalModelPend += modelsFrac.pending;
    totalPriceNum += pricingFrac.numerator;
    totalPriceDen += pricingFrac.denominator;
    totalPricePend += pricingFrac.pending;
    totalPriceInquiry += priceInquiryOnly;
    totalPriceUnpriced += priceUnpriced;
    totalIconNum += iconFrac.numerator;
    totalIconDen += iconFrac.denominator;
  }

  return {
    labs,
    summary: {
      labCount: labs.length,
      models: formatCoverageFraction(totalModelNum, totalModelDen, totalModelPend),
      pricing: formatCoverageFraction(totalPriceNum, totalPriceDen, totalPricePend),
      pricingInquiryOnly: totalPriceInquiry,
      pricingUnpriced: totalPriceUnpriced,
      icons: formatCoverageFraction(totalIconNum, totalIconDen, totalIconDen - totalIconNum),
    },
  };
}

/** Format a `RegistryCoverageReport` into a human-readable multi-line report. */
export function formatCoverageReport(report: RegistryCoverageReport): string {
  if (report.labs.length === 0) {
    return `Coverage Report: 0 lab manifest(s) found.\nSummary: models=${report.summary.models.percentage} (${report.summary.models.numerator}/${report.summary.models.denominator}), pricing=${report.summary.pricing.percentage} (${report.summary.pricing.numerator}/${report.summary.pricing.denominator}, inquiry_only=${report.summary.pricingInquiryOnly}, unpriced=${report.summary.pricingUnpriced}), icons=${report.summary.icons.percentage}\n`;
  }
  const lines: string[] = ["Lab Coverage Report", "-------------------"];
  for (const lab of report.labs) {
    lines.push(
      `${lab.lab} [${lab.group}] (baseline ${lab.baselineDate}):`,
      `  Models : ${lab.models.numerator}/${lab.models.denominator} (${lab.models.percentage}) | pending=${lab.models.pending} | excluded=${lab.models.excluded} | bilingualVerified=${lab.models.bilingualVerified}`,
      `  Pricing: ${lab.pricing.numerator}/${lab.pricing.denominator} (${lab.pricing.percentage}) | pending=${lab.pricing.pending} | inquiry_only=${lab.pricing.inquiryOnly} | unpriced=${lab.pricing.unpriced}`,
      `  Release: >=date ${lab.releasePrecision.atLeastDate.numerator}/${lab.releasePrecision.atLeastDate.denominator} (${lab.releasePrecision.atLeastDate.percentage}) | Bindings verified: ${lab.callBindings.verifiedCoverage.percentage} | Icons: ${lab.icons.coverage.percentage} (official=${lab.icons.official}, derived=${lab.icons.derived}, fallback=${lab.icons.fallback}, restricted=${lab.icons.restricted}, missing=${lab.icons.missing})`,
      `  Catalogs: ${lab.officialCatalogUrls.join(", ")}`,
    );
  }
  lines.push(
    "-------------------",
    `Total (${report.summary.labCount} labs): Models ${report.summary.models.numerator}/${report.summary.models.denominator} (${report.summary.models.percentage}) | Pricing ${report.summary.pricing.numerator}/${report.summary.pricing.denominator} (${report.summary.pricing.percentage}, inquiry_only=${report.summary.pricingInquiryOnly}, unpriced=${report.summary.pricingUnpriced}) | Icons ${report.summary.icons.numerator}/${report.summary.icons.denominator} (${report.summary.icons.percentage})`,
  );
  return `${lines.join("\n")}\n`;
}
