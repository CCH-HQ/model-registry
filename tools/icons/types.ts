export type EntityKind = "org" | "family" | "model" | "provider" | "benchmark" | "resource";

export const ENTITY_DIR_TO_KIND = {
  org: "org",
  families: "family",
  models: "model",
  providers: "provider",
  benchmarks: "benchmark",
  resources: "resource",
} as const satisfies Record<string, EntityKind>;

export type EntityDirName = keyof typeof ENTITY_DIR_TO_KIND;

export const ENTITY_DIRS: readonly EntityDirName[] = [
  "org",
  "families",
  "models",
  "providers",
  "benchmarks",
  "resources",
];

export const ENTITY_MAIN_FILE: Record<EntityKind, string> = {
  org: "org.jsonc",
  family: "family.jsonc",
  model: "model.jsonc",
  provider: "provider.jsonc",
  benchmark: "benchmark.jsonc",
  resource: "resource.jsonc",
};

export const STANDARD_VARIANTS = ["color", "mono", "square-bg"] as const;
export type StandardVariant = (typeof STANDARD_VARIANTS)[number];

export type IconRedistribution = "allowed" | "attributed" | "originalOnly" | "linkOnly" | "pending";

export type IconModification = "allowed" | "colorOnly" | "layoutOnly" | "prohibited" | "pending";

export type IconOrigin = "official" | "authorized_redrawn" | "derived";

export type IconTheme = "light" | "dark" | "any";

export interface IconRecipe {
  sourceVariant: string;
  inputDigest?: string;
  recipeVersion: string;
  canvas: number;
  background?: string;
  scale: number;
  offsetX?: number;
  offsetY?: number;
  cornerRadius?: number;
  monoColor?: string;
  paddingRatio?: number;
}

export interface IconMetadata {
  variant: string;
  source: string;
  rightsUrl: string;
  redistribution: IconRedistribution;
  modification: IconModification;
  origin: IconOrigin;
  file?: string;
  digest?: string;
  viewBox?: string;
  themes: IconTheme[];
  fallback?: string;
  recipe?: IconRecipe;
  license?: string;
  evidence?: Record<string, unknown>;
  notes?: string;
}

export interface ViewBox {
  minX: number;
  minY: number;
  width: number;
  height: number;
  raw: string;
}

export interface IconViolation {
  code: string;
  severity: "error" | "warning";
  entityId?: string;
  variant?: string;
  file?: string;
  line?: number;
  column?: number;
  message: string;
  fix?: string;
}

export interface EntityRelations {
  family?: string;
  parent?: string;
  org?: string;
  authorizedBrandOrgs: string[];
  maintainer?: string;
}

export interface DiscoveredVariant {
  variant: string;
  entityId: string;
  jsoncPath: string;
  svgPath?: string;
  declaredFilePath?: string;
  rawJsonc: string;
  metadata?: IconMetadata;
  parseViolations: IconViolation[];
}

export interface DiscoveredEntity {
  entityId: string;
  kind: EntityKind;
  dirName: EntityDirName;
  /** Relative POSIX path from rootDir, e.g. "org/acme/acme" */
  relativePath: string;
  dirPath: string;
  mainFilePath?: string;
  relations: EntityRelations;
  variants: Map<string, DiscoveredVariant>;
  orphanSvgs: string[];
  parseViolations: IconViolation[];
}

export interface RGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface SvgVisualAnalysis {
  hasGradients: boolean;
  hasPatterns: boolean;
  hasFilters: boolean;
  usesCurrentColor: boolean;
  /** All normalized distinct non-transparent colors present in the SVG */
  distinctColors: string[];
  /** Foreground mark colors (excluding full-bleed square-bg tile rect if detected) */
  markColors: string[];
  /** Detected full-bleed background fill color (if present, e.g. on manual square-bg.svg) */
  backgroundFill?: string;
  isSingleTone: boolean;
  isComplexColor: boolean;
}

export interface VisibilityReport {
  lightContrast: number | null;
  darkContrast: number | null;
  surfaceContrast?: number | null;
  surfaceColor?: string;
  lightVisible: boolean;
  darkVisible: boolean;
  ok: boolean;
  notes: string[];
}

export type ProvenanceResolution = "direct" | "derived" | "fallback" | "restricted" | "missing";

export interface IconProvenance {
  sourceEntity: string | null;
  sourceVariant: string | null;
  resolution: ProvenanceResolution;
  chain?: string[];
}

export type VariantStatus =
  | "ok"
  | "link_only"
  | "pending"
  | "restricted_modification"
  | "restricted_redistribution"
  | "restricted_complex_color"
  | "fallback"
  | "missing"
  | "error";

export interface ManifestVariantEntry {
  variant: string;
  status: VariantStatus;
  outputFile?: string;
  digest?: string;
  sourceDigest?: string;
  viewBox?: string;
  idPrefix?: string;
  manualOverride?: boolean;
  themes?: IconTheme[];
  visibility?: VisibilityReport;
  reason?: string;
  provenance: IconProvenance;
}

export interface ManifestEntityEntry {
  kind: EntityKind;
  path: string;
  variants: Record<string, ManifestVariantEntry>;
}

export interface IconManifest {
  schemaVersion: "1.0.0";
  generatorVersion: string;
  entityCount: number;
  generatedFileCount: number;
  entities: Record<string, ManifestEntityEntry>;
}

export interface BuildIconsOptions {
  rootDir: string;
  outDir: string;
}

export interface BuildIconsResult {
  manifest: IconManifest;
  writtenFiles: string[];
  violations: IconViolation[];
}

export interface CheckIconsOptions {
  rootDir: string;
}

export interface CheckIconsResult {
  ok: boolean;
  deterministic: boolean;
  entityCount: number;
  generatedFileCount: number;
  manifest: IconManifest;
  violations: IconViolation[];
}
