import { z } from "zod";
import {
  decimalString,
  docField,
  evidencePointerMap,
  httpsUrl,
  nonEmptyString,
  nonNegativeDecimalString,
  positiveInt,
} from "../primitives.ts";

const iconRecipeSchema = z.strictObject({
  sourceVariant: nonEmptyString,
  inputDigest: nonEmptyString.optional(),
  recipeVersion: nonEmptyString,
  canvas: positiveInt,
  background: nonEmptyString.optional(),
  scale: z.union([z.number().finite().positive(), nonNegativeDecimalString]),
  offsetX: z.union([z.number().finite(), decimalString]).optional(),
  offsetY: z.union([z.number().finite(), decimalString]).optional(),
  cornerRadius: z.union([z.number().finite().min(0), nonNegativeDecimalString]).optional(),
  monoColor: nonEmptyString.optional(),
  paddingRatio: z.union([z.number().finite().min(0).lt(0.5), nonNegativeDecimalString]).optional(),
});

/**
 * Brand icon variant metadata & synthesis recipe (`<entity>/icons/<variant>.jsonc`).
 * Preserves the exact locked Wave-1A shared interface verbatim.
 */
export const iconSchema = z
  .strictObject({
    variant: docField("icon", "variant", nonEmptyString),
    source: docField("icon", "source", httpsUrl),
    rightsUrl: docField("icon", "rightsUrl", httpsUrl),
    redistribution: docField(
      "icon",
      "redistribution",
      z.enum(["allowed", "attributed", "originalOnly", "linkOnly", "pending"]),
    ),
    modification: docField(
      "icon",
      "modification",
      z.enum(["allowed", "colorOnly", "layoutOnly", "prohibited", "pending"]),
    ),
    origin: docField("icon", "origin", z.enum(["official", "authorized_redrawn", "derived"])),
    file: docField("icon", "file", nonEmptyString).optional(),
    digest: docField("icon", "digest", nonEmptyString).optional(),
    viewBox: docField("icon", "viewBox", nonEmptyString).optional(),
    themes: docField("icon", "themes", z.array(z.enum(["light", "dark", "any"])).min(1)),
    fallback: docField("icon", "fallback", nonEmptyString).optional(),
    recipe: docField("icon", "recipe", iconRecipeSchema).optional(),
    license: docField("icon", "license", nonEmptyString).optional(),
    evidence: docField("icon", "evidence", evidencePointerMap).optional(),
    notes: docField("icon", "notes", nonEmptyString).optional(),
  })
  .refine(
    (v) =>
      !(
        (v.redistribution === "linkOnly" || v.redistribution === "pending") &&
        v.file !== undefined
      ),
    {
      message:
        "Icon with redistribution 'linkOnly' or 'pending' must not declare a committed local 'file'",
      path: ["file"],
    },
  )
  .refine((v) => !(v.origin === "derived" && v.recipe === undefined), {
    message: "Icon with origin 'derived' must declare a deterministic 'recipe'",
    path: ["recipe"],
  })
  .meta({
    id: "https://cch-hq.github.io/model-registry/schemas/icon.schema.json",
    title: "Model Registry Icon Asset",
    description:
      "SVG icon variant metadata, brand rights boundaries, fallback reference, and deterministic synthesis recipe.",
  });

export type IconInput = z.input<typeof iconSchema>;
export type Icon = z.infer<typeof iconSchema>;
