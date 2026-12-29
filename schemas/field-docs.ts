import {
  CORE_FIELD_DOCS,
  type FieldDocMeta,
  SCHEMA_NAMES,
  type SchemaDocBundle,
  type SchemaName,
} from "./field-docs-core.ts";
import { META_FIELD_DOCS } from "./field-docs-meta.ts";

export { SCHEMA_NAMES, type FieldDocMeta, type SchemaDocBundle, type SchemaName };

export const SCHEMA_FIELD_DOCS: Record<SchemaName, SchemaDocBundle> = {
  ...CORE_FIELD_DOCS,
  ...META_FIELD_DOCS,
};

export function getFieldDoc(schemaName: SchemaName, fieldPath: string): FieldDocMeta | undefined {
  return SCHEMA_FIELD_DOCS[schemaName]?.fields[fieldPath];
}
