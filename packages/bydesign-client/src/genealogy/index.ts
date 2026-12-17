// A rep's downline (genealogy), always as ByDesign reports it.
//
// The downline decides what a rep may see (scope), who they may order or enroll on behalf of
// (OBO/EBO) and what team widgets sum over. It must come from ByDesign, never from a local tree:
// AVA built one from order sponsorship and it disagreed with ByDesign.
//
// No standard Freedom endpoint returns a downline, so the brand passes in a downlineSource that
// calls its own tenant endpoint and returns the rows. This module adds caching, name splitting,
// local search and membership checks on top. There is no fallback: if the source fails, every
// call fails.
//
// Ported from AVA lib/obo.js (loadDownline, searchDownline, findDownlineMember), fixing two
// problems there: one directory lookup per member, run one after another (now one batch
// enrichment per load), and a second upstream call on every search (now none).

import { BffError, createCache, type CacheStore } from "@kwikit/bff-core";

// One row as the brand's source returns it. Extra fields are ignored.
export interface DownlineSourceRow {
  RepDID: string | number;
  // "Last, First" for people, the company name for companies.
  RepName?: string | null;
  // Optional: the member's parent in the tree, if the tenant's endpoint sends it. Used by toTree.
  ParentRepDID?: string | number | null;
}

export type DownlineSource = (repDid: string) => Promise<DownlineSourceRow[]>;

export interface DownlineMember {
  repDid: string;
  firstName: string | null;
  lastName: string | null;
  parentRepDid: string | null;
  // Filled only by the enrich hook.
  email: string | null;
}

// Extra fields for some members, keyed by repDid. ByDesign's values win; enrichment only fills
// fields ByDesign left empty.
export type DownlineEnrichment = (members: DownlineMember[]) => Promise<Record<string, Partial<DownlineMember>>>;

export interface GenealogyOptions {
  source: DownlineSource;
  // How long one rep's downline is reused (default 5 min). Check downline sizes with discovery first.
  cacheTtlMs?: number;
  // Shared cache (e.g. Redis). Defaults to in-memory per instance.
  cacheStore?: CacheStore;
  enrich?: DownlineEnrichment;
}

export interface DownlineTreeNode {
  member: DownlineMember;
  children: DownlineTreeNode[];
}

export interface WarmResult {
  ok: { repDid: string; size: number }[];
  failed: { repDid: string; code: string }[];
}

const DEFAULT_CACHE_TTL_MS = 5 * 60_000;

export function createGenealogy({ source, cacheTtlMs = DEFAULT_CACHE_TTL_MS, cacheStore, enrich }: GenealogyOptions) {
  const cache = createCache({ ttlMs: cacheTtlMs, store: cacheStore });

  // The rep's whole downline, the rep excluded, in the source's order. One source call per rep per
  // cache window; concurrent callers share it. Throws when the source fails.
  function loadDownline(repDid: string): Promise<DownlineMember[]> {
    const self = repDid.trim();
    return cache.get(`genealogy:${self}`, async () => {
      const rows = await source(self);
      if (!Array.isArray(rows)) {
        throw new BffError("UPSTREAM_ERROR", { upstream: "bydesign", detail: "downline source did not return an array" });
      }
      const members = toMembers(rows, self);
      return enrich ? applyEnrichment(members, await enrich(members)) : members;
    });
  }

  // Members matching a name, email or RepDID, matched locally over the loaded downline.
  // (ByDesign's own searchString matches names only, not IDs or emails.) No extra source call.
  async function searchDownline(repDid: string, query: string | null | undefined): Promise<DownlineMember[]> {
    const all = await loadDownline(repDid);
    const term = query?.trim().toLowerCase();
    if (!term) return all;
    return all.filter((member) => searchableText(member).some((text) => text.includes(term)));
  }

  // The member with this RepDID if it's in the rep's downline, else null. This is the check
  // rep-scope, OBO and EBO rely on, so it answers only from the source's rows.
  async function findDownlineMember(repDid: string, targetRepDid: string | null | undefined): Promise<DownlineMember | null> {
    const target = targetRepDid?.trim();
    if (!target) return null;
    const all = await loadDownline(repDid);
    return all.find((member) => member.repDid === target) ?? null;
  }

  // Loads downlines ahead of time, e.g. from the nightly sync. Failures are reported, not thrown.
  async function warm(repDids: string[], { concurrency = 4 }: { concurrency?: number } = {}): Promise<WarmResult> {
    const result: WarmResult = { ok: [], failed: [] };
    for (let i = 0; i < repDids.length; i += concurrency) {
      const batch = repDids.slice(i, i + concurrency);
      const settled = await Promise.allSettled(batch.map((repDid) => loadDownline(repDid)));
      settled.forEach((outcome, index) => {
        const repDid = batch[index];
        if (outcome.status === "fulfilled") result.ok.push({ repDid, size: outcome.value.length });
        else result.failed.push({ repDid, code: outcome.reason instanceof BffError ? outcome.reason.code : "INTERNAL" });
      });
    }
    return result;
  }

  return { loadDownline, searchDownline, findDownlineMember, warm };
}

export type Genealogy = ReturnType<typeof createGenealogy>;

// Builds a tree for display from loaded members. Members whose parent isn't known (or isn't in
// the list) hang directly under the root. Never persist the result: reload from ByDesign instead.
export function toTree(rootRepDid: string, members: DownlineMember[]): DownlineTreeNode[] {
  const nodes = new Map(members.map((member) => [member.repDid, { member, children: [] as DownlineTreeNode[] }]));
  const roots: DownlineTreeNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.member.parentRepDid;
    const parentNode = parent && parent !== rootRepDid ? nodes.get(parent) : undefined;
    if (parentNode && parentNode !== node) parentNode.children.push(node);
    else roots.push(node);
  }
  return roots;
}

// "Last, First" → { firstName, lastName }. Company names have no comma and are kept whole as the last name.
export function splitRepName(raw: string | null | undefined): { firstName: string | null; lastName: string | null } {
  const name = raw?.trim() ?? "";
  const comma = name.indexOf(",");
  if (comma === -1) return { firstName: null, lastName: name || null };
  return {
    firstName: name.slice(comma + 1).trim() || null,
    lastName: name.slice(0, comma).trim() || null,
  };
}

// Drops the rep itself, duplicates and rows without a RepDID (the source may include the rep).
function toMembers(rows: DownlineSourceRow[], self: string): DownlineMember[] {
  const members: DownlineMember[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const repDid = idOf(row.RepDID);
    if (!repDid || repDid === self || seen.has(repDid)) continue;
    seen.add(repDid);
    members.push({ repDid, ...splitRepName(row.RepName), parentRepDid: idOf(row.ParentRepDID), email: null });
  }
  return members;
}

function idOf(value: unknown): string | null {
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function applyEnrichment(members: DownlineMember[], extra: Record<string, Partial<DownlineMember>>): DownlineMember[] {
  return members.map((member) => {
    const fill = extra[member.repDid];
    if (!fill) return member;
    const merged = { ...member };
    for (const key of ["firstName", "lastName", "parentRepDid", "email"] as const) {
      if (merged[key] === null && typeof fill[key] === "string") merged[key] = fill[key] as string;
    }
    return merged;
  });
}

function searchableText(member: DownlineMember): string[] {
  const { repDid, email, firstName, lastName } = member;
  return [
    repDid,
    email,
    firstName,
    lastName,
    [firstName, lastName].filter(Boolean).join(" "),
    [lastName, firstName].filter(Boolean).join(" "),
  ].filter((text): text is string => Boolean(text)).map((text) => text.toLowerCase());
}
