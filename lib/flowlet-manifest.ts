// The manifest of a Flowlet (flowplan-plugin.json, "manifestVersion": 2):
// a copy of the checks in Flowplan's lib/flowlet-manifest.ts – what passes
// here must pass there. Change it together with the server. No server
// imports: the template page and the submit form use the grants too.
import { z } from "zod";

const DEFAULT_FRAME_HEIGHT = 200;
const MIN_FRAME_HEIGHT = 40;
const MAX_FRAME_HEIGHT = 2000;

// What a Flowlet may ask for. Records always with the reader's own rights;
// "delete" does not exist. "user.self" is optional: whoever approves may
// leave it out. Network origins only where the administrators
// of the Flowplan instance allow them.
export const RECORD_GRANTS = ["records.read", "records.subscribe", "records.update", "records.create"] as const;
export const PLAIN_GRANTS = [
  ...RECORD_GRANTS,
  "page.read",
  "user.self",
  // Start the workflows that wait for one of the manifest's events.
  "workflow.trigger",
  // Hand over a still picture of the block for published pages and exports.
  "snapshot",
  // Send short-lived messages to the other people who have the block open.
  "live",
] as const;
export type PlainGrant = (typeof PLAIN_GRANTS)[number];
export const OPTIONAL_GRANTS: readonly string[] = ["user.self"];
// "network:https://api.example.org" (an origin: scheme, host, port; HTTPS only).
export const NETWORK_GRANT = /^network:https:\/\/[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(:\d{1,5})?$/;
export const isNetworkGrant = (grant: string) => NETWORK_GRANT.test(grant);
export const networkOrigin = (grant: string) => grant.slice("network:".length);
export const flowletGrant = z
  .string()
  .trim()
  .transform((value) => (value.startsWith("network:") ? value.toLowerCase() : value))
  .refine((value) => (PLAIN_GRANTS as readonly string[]).includes(value) || isNetworkGrant(value), "Unbekannte Berechtigung.");

export const PROPERTY_TYPES = ["text", "number", "checkbox", "select", "multiSelect", "date", "url", "person"] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

const key = z.string().regex(/^[a-zA-Z][\w-]{0,39}$/, "Schlüssel bestehen aus Buchstaben, Ziffern, _ und -.");
const name = z.string().trim().min(1).max(60);
export const dataSourceSchema = z.object({
  name,
  description: z.string().trim().max(200).optional(),
  properties: z
    .record(key, z.object({ name, type: z.enum(PROPERTY_TYPES), required: z.boolean().default(false) }))
    .refine((value) => Object.keys(value).length >= 1 && Object.keys(value).length <= 30, "1 bis 30 Eigenschaften."),
});
export type DataSource = z.infer<typeof dataSourceSchema>;

// A relative path inside the bundle (no scheme, no "..", no backslash).
export const BUNDLE_PATH = /^(?!.*(^|\/)\.\.?(\/|$))[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}(\/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}){0,7}$/;
const bundlePath = z.string().trim().regex(BUNDLE_PATH, "Der Einstieg muss ein Pfad im Paket sein.");
// Where a block type can be used (docs/specs/flowlets.md "Surfaces").
export const FLOWLET_SURFACES = ["page", "home", "dashboard", "database", "whiteboard"] as const;
export type FlowletSurface = (typeof FLOWLET_SURFACES)[number];
const field = z.object({ name, type: z.enum(PROPERTY_TYPES), required: z.boolean().default(false) });
const fields = z.record(key, field).refine((value) => Object.keys(value).length <= 20, "Höchstens 20 Felder.");
// An action is data, never code: Flowplan itself creates or changes one
// record with it (workflow step, MCP tool). A value is fixed or one input.
export const flowletActionSchema = z.object({
  name,
  description: z.string().trim().max(300).optional(),
  source: key,
  op: z.enum(["create", "update"]),
  inputs: fields.default({}),
  values: z
    .record(key, z.union([z.object({ input: key }).strict(), z.object({ value: z.union([z.string().max(500), z.number(), z.boolean()]) }).strict()]))
    .refine((value) => Object.keys(value).length >= 1 && Object.keys(value).length <= 30, "1 bis 30 Eigenschaften."),
});
export type FlowletAction = z.infer<typeof flowletActionSchema>;
// An event a block may report to workflows, with its values.
export const flowletEventSchema = z.object({ name, description: z.string().trim().max(300).optional(), values: fields.default({}) });
export type FlowletEvent = z.infer<typeof flowletEventSchema>;
const settingField = z.object({
  type: z.enum(["string", "number", "boolean"]),
  label: z.string().trim().min(1).max(80),
  default: z.union([z.string().max(500), z.number(), z.boolean()]).optional(),
});

export const flowletManifestSchema = z
  .object({
    manifestVersion: z.literal(2),
    name,
    version: z.string().trim().regex(/^\d{1,4}\.\d{1,4}\.\d{1,4}([-+][\w.-]{1,30})?$/, "Version im Format 1.2.3 angeben."),
    description: z.string().trim().max(300).optional(),
    entry: bundlePath.default("index.html"),
    blocks: z
      .array(
        z.object({
          type: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/, "Blocktypen bestehen aus Kleinbuchstaben, Ziffern und Bindestrichen."),
          label: name,
          icon: z.string().trim().max(8).optional(),
          description: z.string().trim().max(160).optional(),
          entry: bundlePath.optional(),
          // The data sources this block type uses (keys of dataSources).
          dataSources: z.array(key).max(5).optional(),
          surfaces: z.array(z.enum(FLOWLET_SURFACES)).min(1).max(FLOWLET_SURFACES.length).optional(),
        }),
      )
      .min(1)
      .max(20)
      .refine((blocks) => new Set(blocks.map((b) => b.type)).size === blocks.length, "Blocktypen müssen eindeutig sein."),
    dataSources: z
      .record(key, dataSourceSchema)
      .refine((value) => Object.keys(value).length <= 5, "Höchstens 5 Datenquellen.")
      .default({}),
    grants: z.array(flowletGrant).max(20).default([]),
    actions: z
      .record(key, flowletActionSchema)
      .refine((value) => Object.keys(value).length <= 10, "Höchstens 10 Aktionen.")
      .default({}),
    events: z
      .record(key, flowletEventSchema)
      .refine((value) => Object.keys(value).length <= 10, "Höchstens 10 Ereignisse.")
      .default({}),
    size: z
      .object({
        height: z.number().int().min(MIN_FRAME_HEIGHT).max(MAX_FRAME_HEIGHT).default(DEFAULT_FRAME_HEIGHT),
        maxHeight: z.number().int().min(MIN_FRAME_HEIGHT).max(MAX_FRAME_HEIGHT).default(800),
      })
      .default({ height: DEFAULT_FRAME_HEIGHT, maxHeight: 800 }),
    settings: z
      .record(z.string().regex(/^[a-zA-Z][\w-]{0,39}$/), settingField)
      .refine((value) => Object.keys(value).length <= 20, "Höchstens 20 Einstellungen.")
      .default({}),
  })
  .superRefine((manifest, ctx) => {
    for (const block of manifest.blocks)
      for (const source of block.dataSources || [])
        if (!manifest.dataSources[source]) ctx.addIssue({ code: "custom", path: ["blocks"], message: `Unbekannte Datenquelle: ${source}` });
    if (manifest.grants.some((g) => g.startsWith("records.")) && !Object.keys(manifest.dataSources).length)
      ctx.addIssue({ code: "custom", path: ["dataSources"], message: "Datensatz-Berechtigungen brauchen eine Datenquelle." });
    for (const [id, action] of Object.entries(manifest.actions)) {
      const issue = (message: string) => ctx.addIssue({ code: "custom", path: ["actions", id], message });
      const properties = manifest.dataSources[action.source]?.properties;
      if (!properties) issue(`Unbekannte Datenquelle: ${action.source}`);
      if (!manifest.grants.includes(`records.${action.op}`)) issue(`Die Aktion braucht die Berechtigung records.${action.op}.`);
      for (const [property, value] of Object.entries(action.values)) {
        if (properties && !properties[property]) issue(`Unbekannte Eigenschaft: ${property}`);
        if ("input" in value && !action.inputs[value.input]) issue(`Unbekannte Eingabe: ${value.input}`);
      }
    }
    if (Object.keys(manifest.events).length && !manifest.grants.includes("workflow.trigger"))
      ctx.addIssue({ code: "custom", path: ["events"], message: "Ereignisse brauchen die Berechtigung workflow.trigger." });
  })
  .transform((manifest) => ({ ...manifest, grants: [...new Set(manifest.grants)].sort() }));
export type FlowletManifest = z.infer<typeof flowletManifestSchema>;
