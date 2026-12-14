import { Project } from '../types/project';

/**
 * Remove invisible Unicode characters and normalize internal/outer whitespace.
 */
export function cleanPersonnelDisplay(raw?: string | null): string {
  return String(raw || '')
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Canonical comparison key for Thai personnel names:
 * - Cleans invisible characters and redundant spaces
 * - Normalizes spacing right after titles/dots
 * - Treats "น.ส." / "นส." / "นางสาว" as equivalent
 * - Treats "ว่าที่ ร.ต." / "ว่าที่ร้อยตรี" as equivalent
 */
export function getPersonnelCanonicalKey(raw?: string | null): string {
  let s = cleanPersonnelDisplay(raw);
  if (!s) return '';

  // Remove space between dot-abbreviations and following text (e.g. "น.ส. เกศรินทร์" -> "น.ส.เกศรินทร์")
  s = s.replace(/\.\s+/g, '.');

  // Normalize equivalent prefixes
  s = s
    .replace(/^(?:น\.?ส\.?|นางสาว)\s*/i, 'นางสาว')
    .replace(/^ว่าที่\s*(?:ร\.?ต\.?|ร้อยตรี)\s*/i, 'ว่าที่ร.ต.')
    .replace(/^(นาย|นาง)\s+/i, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  return s;
}

/**
 * Strip Thai honorific / rank prefix to compare core first+last name.
 */
export function stripPersonnelTitlePrefix(raw?: string | null): string {
  let s = cleanPersonnelDisplay(raw).replace(/\.\s+/g, '.');
  s = s
    .replace(
      /^(ว่าที่\s*(?:ร\.?ต\.?|ร้อยตรี)|จ\.ส\.อ\.|ส\.อ\.|ร\.ต\.|ด\.ต\.|พ\.ต\.ท\.|พ\.ต\.อ\.|ดร\.|ผศ\.|นางสาว|น\.?ส\.?|นาย|นาง)\s*/i,
      ''
    )
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return s;
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) dp[j] = j;

  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
}

export interface PersonnelVariantEntry {
  rawName: string;
  cleanName: string;
  canonicalKey: string;
  coreName: string;
  projectCount: number;
  occurrenceCount: number;
  hasDirtyWhitespace: boolean;
}

export interface PersonnelMergeSuggestionGroup {
  id: string;
  reason: 'exact_canonical' | 'same_core_name' | 'fuzzy_typo';
  reasonLabel: string;
  suggestedTarget: string;
  variants: PersonnelVariantEntry[];
  totalProjects: number;
}

export interface PersonnelInventory {
  variants: PersonnelVariantEntry[];
  suggestedGroups: PersonnelMergeSuggestionGroup[];
}

/**
 * Split multi-person strings (e.g. "นาย ก, นาย ข" from supervisorName) into individual clean names.
 */
export function splitPersonnelNames(raw?: string | null): string[] {
  if (!raw) return [];
  return String(raw)
    .split(/[\n,;]+/)
    .map(part => cleanPersonnelDisplay(part.replace(/\s*\(.*?\)\s*/g, '')))
    .filter(name => Boolean(name) && name !== '-');
}

function collectRawPersonnelOccurrencesFromProject(p: Project): string[] {
  const list: string[] = [];
  const push = (val?: string | null) => {
    if (!val) return;
    String(val)
      .split(/[\n,;]+/)
      .forEach(part => {
        const withoutParens = part.replace(/\s*\(.*?\)\s*/g, '');
        const cleaned = cleanPersonnelDisplay(withoutParens);
        if (!cleaned || cleaned === '-') return;
        list.push(withoutParens.trim() || cleaned);
      });
  };
  push(p.responsiblePerson);
  push(p.torAuthor);
  p.torAuthors?.forEach(a => push(a?.name));
  push(p.supervisorName);
  p.supervisors?.forEach(s => push(s?.name));
  p.torCommittees?.forEach(c => push(c?.name));
  p.inspectCommittees?.forEach(c => push(c?.name));
  push(p.torRemunerationPayee);
  return list;
}

/**
 * Scan all projects and collect raw spelling variants + auto-detected duplicate/typo groups.
 */
export function extractPersonnelInventory(projects: Project[]): PersonnelInventory {
  const variantMap = new Map<
    string,
    {
      rawName: string;
      cleanName: string;
      canonicalKey: string;
      coreName: string;
      projectIds: Set<string>;
      occurrenceCount: number;
      hasDirtyWhitespace: boolean;
    }
  >();

  projects.forEach(p => {
    const rawList = collectRawPersonnelOccurrencesFromProject(p);
    rawList.forEach(rawName => {
      const cleanName = cleanPersonnelDisplay(rawName);
      if (!cleanName || cleanName === '-') return;
      const existing = variantMap.get(rawName);
      if (existing) {
        existing.projectIds.add(p.id);
        existing.occurrenceCount += 1;
      } else {
        variantMap.set(rawName, {
          rawName,
          cleanName,
          canonicalKey: getPersonnelCanonicalKey(rawName),
          coreName: stripPersonnelTitlePrefix(rawName),
          projectIds: new Set([p.id]),
          occurrenceCount: 1,
          hasDirtyWhitespace: rawName !== cleanName
        });
      }
    });
  });

  const variants: PersonnelVariantEntry[] = Array.from(variantMap.values())
    .map(v => ({
      rawName: v.rawName,
      cleanName: v.cleanName,
      canonicalKey: v.canonicalKey,
      coreName: v.coreName,
      projectCount: v.projectIds.size,
      occurrenceCount: v.occurrenceCount,
      hasDirtyWhitespace: v.hasDirtyWhitespace
    }))
    .sort((a, b) => a.cleanName.localeCompare(b.cleanName, 'th'));

  const pickBestTarget = (items: PersonnelVariantEntry[]): string => {
    const sorted = [...items].sort((a, b) => {
      // Prefer clean whitespace, then higher projectCount, then higher occurrenceCount, then longer prefix (e.g. has title)
      if (a.hasDirtyWhitespace !== b.hasDirtyWhitespace) {
        return a.hasDirtyWhitespace ? 1 : -1;
      }
      if (b.projectCount !== a.projectCount) return b.projectCount - a.projectCount;
      if (b.occurrenceCount !== a.occurrenceCount) return b.occurrenceCount - a.occurrenceCount;
      return b.cleanName.length - a.cleanName.length;
    });
    return sorted[0]?.cleanName || '';
  };

  const countUniqueProjectsForVariants = (rawNames: string[]): number => {
    const set = new Set<string>();
    rawNames.forEach(rn => {
      variantMap.get(rn)?.projectIds.forEach(id => set.add(id));
    });
    return set.size;
  };

  const suggestedGroups: PersonnelMergeSuggestionGroup[] = [];
  const usedRawNames = new Set<string>();

  // 1. Canonical exact-equivalent groups (spacing, invisible chars, น.ส. <-> นางสาว)
  const canonicalBuckets = new Map<string, PersonnelVariantEntry[]>();
  variants.forEach(v => {
    if (!v.canonicalKey) return;
    const arr = canonicalBuckets.get(v.canonicalKey) || [];
    arr.push(v);
    canonicalBuckets.set(v.canonicalKey, arr);
  });

  canonicalBuckets.forEach((items, key) => {
    const hasDirtySingle = items.length === 1 && items[0].hasDirtyWhitespace;
    if (items.length >= 2 || hasDirtySingle) {
      items.forEach(i => usedRawNames.add(i.rawName));
      suggestedGroups.push({
        id: `canon-${key}`,
        reason: 'exact_canonical',
        reasonLabel: items.length >= 2 ? 'คำนำหน้าหรือเว้นวรรคต่างกัน' : 'มีอักขระซ่อนหรือเว้นวรรคเกิน',
        suggestedTarget: pickBestTarget(items),
        variants: items,
        totalProjects: countUniqueProjectsForVariants(items.map(i => i.rawName))
      });
    }
  });

  // 2. Core-name groups (e.g. without prefix vs with prefix) among remaining canonical representatives
  const remaining = variants.filter(v => !usedRawNames.has(v.rawName));
  const coreBuckets = new Map<string, PersonnelVariantEntry[]>();
  remaining.forEach(v => {
    if (!v.coreName) return;
    const arr = coreBuckets.get(v.coreName) || [];
    arr.push(v);
    coreBuckets.set(v.coreName, arr);
  });

  coreBuckets.forEach((items, coreKey) => {
    if (items.length >= 2) {
      items.forEach(i => usedRawNames.add(i.rawName));
      suggestedGroups.push({
        id: `core-${coreKey}`,
        reason: 'same_core_name',
        reasonLabel: 'ชื่อ-สกุลตรงกัน (ต่างคำนำหน้า)',
        suggestedTarget: pickBestTarget(items),
        variants: items,
        totalProjects: countUniqueProjectsForVariants(items.map(i => i.rawName))
      });
    }
  });

  // 3. Fuzzy typo similarity (edit distance <= 2 on coreName) among still-remaining items
  const stillRemaining = variants.filter(v => !usedRawNames.has(v.rawName));
  const fuzzyVisited = new Set<string>();

  for (let i = 0; i < stillRemaining.length; i++) {
    const base = stillRemaining[i];
    if (fuzzyVisited.has(base.rawName) || base.coreName.length < 6) continue;

    const cluster: PersonnelVariantEntry[] = [base];
    for (let j = i + 1; j < stillRemaining.length; j++) {
      const cand = stillRemaining[j];
      if (fuzzyVisited.has(cand.rawName) || cand.coreName.length < 6) continue;
      if (Math.abs(base.coreName.length - cand.coreName.length) > 2) continue;

      const dist = levenshteinDistance(base.coreName, cand.coreName);
      const maxDist = base.coreName.length >= 10 ? 2 : 1;
      if (dist > 0 && dist <= maxDist) {
        cluster.push(cand);
      }
    }

    if (cluster.length >= 2) {
      cluster.forEach(c => {
        fuzzyVisited.add(c.rawName);
        usedRawNames.add(c.rawName);
      });
      suggestedGroups.push({
        id: `fuzzy-${base.coreName}`,
        reason: 'fuzzy_typo',
        reasonLabel: 'ชื่อสะกดคล้ายกัน (อาจพิมพ์คลาดเคลื่อน)',
        suggestedTarget: pickBestTarget(cluster),
        variants: cluster,
        totalProjects: countUniqueProjectsForVariants(cluster.map(c => c.rawName))
      });
    }
  }

  suggestedGroups.sort((a, b) => b.totalProjects - a.totalProjects);

  return { variants, suggestedGroups };
}

export interface MergePersonnelResult {
  projects: Project[];
  updatedProjectsCount: number;
  updatedFieldsCount: number;
}

/**
 * Replace any selected raw personnel spellings with a single standardized name across all project fields.
 */
export function mergePersonnelNamesInProjects(
  projects: Project[],
  sourceRawNames: string[],
  targetStandardName: string
): MergePersonnelResult {
  const cleanTarget = cleanPersonnelDisplay(targetStandardName);
  if (!cleanTarget || sourceRawNames.length === 0) {
    return { projects, updatedProjectsCount: 0, updatedFieldsCount: 0 };
  }

  const sourceSet = new Set(sourceRawNames);
  // Also match cleaned versions of sourceRawNames so equivalent whitespace variants are caught cleanly
  const sourceCleanSet = new Set(sourceRawNames.map(cleanPersonnelDisplay));
  const shouldReplace = (val?: string | null): boolean => {
    if (!val) return false;
    if (val === cleanTarget) return false;
    return sourceSet.has(val) || sourceCleanSet.has(cleanPersonnelDisplay(val));
  };

  const replaceNameTokens = (val?: string | null): { changed: boolean; value: string } => {
    if (!val) return { changed: false, value: '' };
    if (/[\n,;]/.test(val)) {
      const tokens = String(val).split(/([\n,;]+)/);
      let anyChanged = false;
      const rebuilt = tokens
        .map((tok, idx) => {
          if (idx % 2 === 1) return tok;
          const parenMatch = tok.match(/^(\s*)(.+?)(\s*\([^)]*\)\s*)$/);
          if (parenMatch) {
            const [, lead, baseName, suffix] = parenMatch;
            if (shouldReplace(baseName)) {
              anyChanged = true;
              return `${lead}${cleanTarget}${suffix}`;
            }
            return tok;
          }
          if (shouldReplace(tok)) {
            anyChanged = true;
            const leadingWs = tok.match(/^\s*/)?.[0] || '';
            const trailingWs = tok.match(/\s*$/)?.[0] || '';
            return `${leadingWs}${cleanTarget}${trailingWs}`;
          }
          return tok;
        })
        .join('');
      return { changed: anyChanged, value: anyChanged ? rebuilt : val };
    }

    const parenMatch = String(val).match(/^(.+?)(\s*\([^)]*\)\s*)$/);
    if (parenMatch) {
      const [, baseName, suffix] = parenMatch;
      if (shouldReplace(baseName)) {
        return { changed: true, value: `${cleanTarget}${suffix}` };
      }
      return { changed: false, value: val };
    }

    if (shouldReplace(val)) {
      return { changed: true, value: cleanTarget };
    }
    return { changed: false, value: val };
  };

  const nowIso = new Date().toISOString();
  let updatedProjectsCount = 0;
  let updatedFieldsCount = 0;

  const nextProjects = projects.map(p => {
    let projectChanged = false;
    const next: Project = { ...p };

    const respRes = replaceNameTokens(p.responsiblePerson);
    if (respRes.changed) {
      next.responsiblePerson = respRes.value;
      projectChanged = true;
      updatedFieldsCount += 1;
    }

    const torRes = replaceNameTokens(p.torAuthor);
    if (torRes.changed) {
      next.torAuthor = torRes.value;
      projectChanged = true;
      updatedFieldsCount += 1;
    }

    if (p.torAuthors && p.torAuthors.length > 0) {
      let arrChanged = false;
      const mapped = p.torAuthors.map(a => {
        const r = replaceNameTokens(a?.name);
        if (r.changed) {
          arrChanged = true;
          updatedFieldsCount += 1;
          return { ...a, name: r.value };
        }
        return a;
      });
      if (arrChanged) {
        next.torAuthors = mapped;
        projectChanged = true;
      }
    }

    const supRes = replaceNameTokens(p.supervisorName);
    if (supRes.changed) {
      next.supervisorName = supRes.value;
      projectChanged = true;
      updatedFieldsCount += 1;
    }

    const torPayeeRes = replaceNameTokens(p.torRemunerationPayee);
    if (torPayeeRes.changed) {
      next.torRemunerationPayee = torPayeeRes.value;
      projectChanged = true;
      updatedFieldsCount += 1;
    }

    if (p.torCommittees && p.torCommittees.length > 0) {
      let arrChanged = false;
      const mapped = p.torCommittees.map(m => {
        const r = replaceNameTokens(m?.name);
        if (r.changed) {
          arrChanged = true;
          updatedFieldsCount += 1;
          return { ...m, name: r.value };
        }
        return m;
      });
      if (arrChanged) {
        next.torCommittees = mapped;
        projectChanged = true;
      }
    }

    if (p.supervisors && p.supervisors.length > 0) {
      let arrChanged = false;
      const mapped = p.supervisors.map(s => {
        const r = replaceNameTokens(s?.name);
        if (r.changed) {
          arrChanged = true;
          updatedFieldsCount += 1;
          return { ...s, name: r.value };
        }
        return s;
      });
      if (arrChanged) {
        next.supervisors = mapped;
        projectChanged = true;
      }
    }

    if (p.inspectCommittees && p.inspectCommittees.length > 0) {
      let arrChanged = false;
      const mapped = p.inspectCommittees.map(m => {
        const r = replaceNameTokens(m?.name);
        if (r.changed) {
          arrChanged = true;
          updatedFieldsCount += 1;
          return { ...m, name: r.value };
        }
        return m;
      });
      if (arrChanged) {
        next.inspectCommittees = mapped;
        projectChanged = true;
      }
    }

    if (p.remunerations && p.remunerations.length > 0) {
      let arrChanged = false;
      const mapped = p.remunerations.map(rem => {
        const r = replaceNameTokens(rem.payeeName);
        if (r.changed) {
          arrChanged = true;
          updatedFieldsCount += 1;
          return { ...rem, payeeName: r.value };
        }
        return rem;
      });
      if (arrChanged) {
        next.remunerations = mapped;
        projectChanged = true;
      }
    }

    if (projectChanged) {
      next.updatedAt = nowIso;
      updatedProjectsCount += 1;
      return next;
    }
    return p;
  });

  return {
    projects: nextProjects,
    updatedProjectsCount,
    updatedFieldsCount
  };
}
