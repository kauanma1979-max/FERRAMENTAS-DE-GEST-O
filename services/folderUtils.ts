import { ManagementTool } from '../types';

export const ALL_TOOLS_VIEW = '__ALL__';
export const UNCATEGORIZED_VIEW = '__UNCATEGORIZED__';

export const RESERVED_FOLDER_LABELS = [
  'todas as ferramentas',
  'sem categoria',
];

export interface FolderSummary {
  name: string;
  count: number;
  isEmptySessionOnly: boolean;
}

export interface FolderGroup {
  key: string;
  label: string;
  isUncategorized: boolean;
  tools: ManagementTool[];
}

export const normalizeCategoryName = (raw?: string | null): string => {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ');
};

export const getToolCategoryKey = (tool: ManagementTool): string => {
  const normalized = normalizeCategoryName(tool.category);
  return normalized ? normalized.toLowerCase() : UNCATEGORIZED_VIEW;
};

export const folderNamesEqual = (a?: string | null, b?: string | null): boolean => {
  return normalizeCategoryName(a).toLowerCase() === normalizeCategoryName(b).toLowerCase();
};

export const validateFolderName = (
  rawName: string,
  existingFolders: string[],
  ignoreFolderName?: string
): { valid: boolean; normalized: string; error?: string } => {
  const normalized = normalizeCategoryName(rawName);

  if (!normalized) {
    return {
      valid: false,
      normalized: '',
      error: 'Informe um nome para a pasta.',
    };
  }

  if (RESERVED_FOLDER_LABELS.includes(normalized.toLowerCase())) {
    return {
      valid: false,
      normalized,
      error: `"${normalized}" é um nome reservado do sistema. Escolha outro nome.`,
    };
  }

  const ignoreLower = ignoreFolderName
    ? normalizeCategoryName(ignoreFolderName).toLowerCase()
    : null;

  const isDuplicate = existingFolders.some((existing) => {
    const existingLower = normalizeCategoryName(existing).toLowerCase();
    if (ignoreLower && existingLower === ignoreLower) {
      return false;
    }
    return existingLower === normalized.toLowerCase();
  });

  if (isDuplicate) {
    return {
      valid: false,
      normalized,
      error: `Já existe uma pasta chamada "${normalized}".`,
    };
  }

  return { valid: true, normalized };
};

export const getDerivedFolders = (
  tools: ManagementTool[],
  sessionEmptyFolders: string[] = []
): {
  folders: FolderSummary[];
  uncategorizedCount: number;
  totalCount: number;
} => {
  const countsByKey = new Map<string, { name: string; count: number; isEmptySessionOnly: boolean }>();
  let uncategorizedCount = 0;

  for (const tool of tools) {
    const name = normalizeCategoryName(tool.category);
    if (!name) {
      uncategorizedCount++;
      continue;
    }
    const key = name.toLowerCase();
    const existing = countsByKey.get(key);
    if (existing) {
      existing.count++;
    } else {
      countsByKey.set(key, { name, count: 1, isEmptySessionOnly: false });
    }
  }

  for (const rawSessionFolder of sessionEmptyFolders) {
    const name = normalizeCategoryName(rawSessionFolder);
    if (!name) continue;
    if (RESERVED_FOLDER_LABELS.includes(name.toLowerCase())) continue;
    const key = name.toLowerCase();
    if (!countsByKey.has(key)) {
      countsByKey.set(key, { name, count: 0, isEmptySessionOnly: true });
    }
  }

  const folders = Array.from(countsByKey.values()).sort((a, b) =>
    a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' })
  );

  return {
    folders,
    uncategorizedCount,
    totalCount: tools.length,
  };
};

export const getFolderGroups = (
  tools: ManagementTool[],
  sessionEmptyFolders: string[] = []
): FolderGroup[] => {
  const groupsByKey = new Map<string, FolderGroup>();
  const uncategorizedTools: ManagementTool[] = [];

  for (const tool of tools) {
    const name = normalizeCategoryName(tool.category);
    if (!name) {
      uncategorizedTools.push(tool);
      continue;
    }
    const key = name.toLowerCase();
    const existing = groupsByKey.get(key);
    if (existing) {
      existing.tools.push(tool);
    } else {
      groupsByKey.set(key, {
        key: existingNameOrFallback(name),
        label: name,
        isUncategorized: false,
        tools: [tool],
      });
    }
  }

  for (const rawSessionFolder of sessionEmptyFolders) {
    const name = normalizeCategoryName(rawSessionFolder);
    if (!name || RESERVED_FOLDER_LABELS.includes(name.toLowerCase())) continue;
    const key = name.toLowerCase();
    if (!groupsByKey.has(key)) {
      groupsByKey.set(key, {
        key: existingNameOrFallback(name),
        label: name,
        isUncategorized: false,
        tools: [],
      });
    }
  }

  const sortedFolderGroups = Array.from(groupsByKey.values()).sort((a, b) =>
    a.label.localeCompare(b.label, 'pt-BR', { sensitivity: 'base' })
  );

  if (uncategorizedTools.length > 0 || sortedFolderGroups.length === 0) {
    sortedFolderGroups.push({
      key: UNCATEGORIZED_VIEW,
      label: 'Sem categoria',
      isUncategorized: true,
      tools: uncategorizedTools,
    });
  }

  return sortedFolderGroups;
};

const existingNameOrFallback = (name: string): string => name;

export const filterToolsByView = (
  tools: ManagementTool[],
  activeView: string
): ManagementTool[] => {
  if (activeView === ALL_TOOLS_VIEW) {
    return tools;
  }
  if (activeView === UNCATEGORIZED_VIEW) {
    return tools.filter((t) => !normalizeCategoryName(t.category));
  }
  return tools.filter((t) => folderNamesEqual(t.category, activeView));
};

export const applyToolCategory = (
  tool: ManagementTool,
  targetFolder: string | undefined
): ManagementTool => {
  const normalized =
    targetFolder === UNCATEGORIZED_VIEW ? '' : normalizeCategoryName(targetFolder);
  if (!normalized) {
    const { category: _removed, ...rest } = tool;
    return rest;
  }
  return {
    ...tool,
    category: normalized,
  };
};

export const moveToolToFolder = (
  tools: ManagementTool[],
  toolId: string,
  targetFolder: string
): { tools: ManagementTool[]; changed: boolean; movedTool?: ManagementTool } => {
  const index = tools.findIndex((t) => t.id === toolId);
  if (index === -1) {
    return { tools, changed: false };
  }

  const current = tools[index];
  const targetNormalized =
    targetFolder === UNCATEGORIZED_VIEW ? '' : normalizeCategoryName(targetFolder);
  const currentNormalized = normalizeCategoryName(current.category);

  if (currentNormalized === targetNormalized) {
    return { tools, changed: false, movedTool: current };
  }

  const updatedTool = applyToolCategory(current, targetNormalized || undefined);
  const next = tools.map((t) => (t.id === toolId ? updatedTool : t));
  return { tools: next, changed: true, movedTool: updatedTool };
};

export const reorderToolsById = (
  tools: ManagementTool[],
  draggedId: string,
  targetId: string,
  options?: { syncCategoryWithTarget?: boolean }
): { tools: ManagementTool[]; changed: boolean; movedCategory?: string } => {
  if (!draggedId || !targetId || draggedId === targetId) {
    return { tools, changed: false };
  }

  const fromIndex = tools.findIndex((t) => t.id === draggedId);
  const toIndex = tools.findIndex((t) => t.id === targetId);
  if (fromIndex === -1 || toIndex === -1) {
    return { tools, changed: false };
  }

  const draggedTool = tools[fromIndex];
  const targetTool = tools[toIndex];
  const shouldSyncCategory = Boolean(options?.syncCategoryWithTarget);
  const targetCategory = normalizeCategoryName(targetTool.category);
  const draggedCategory = normalizeCategoryName(draggedTool.category);
  const categoryChanged = shouldSyncCategory && draggedCategory !== targetCategory;

  const updatedDragged = shouldSyncCategory
    ? applyToolCategory(draggedTool, targetCategory || undefined)
    : draggedTool;

  const next = [...tools];
  next.splice(fromIndex, 1);
  const adjustedToIndex = next.findIndex((t) => t.id === targetId);
  const insertIndex = fromIndex < toIndex ? adjustedToIndex + 1 : adjustedToIndex;
  next.splice(insertIndex, 0, updatedDragged);

  return {
    tools: next,
    changed: true,
    ...(categoryChanged ? { movedCategory: targetCategory || UNCATEGORIZED_VIEW } : {}),
  };
};

export const renameFolderInTools = (
  tools: ManagementTool[],
  oldName: string,
  newName: string
): { tools: ManagementTool[]; updatedCount: number } => {
  const normalizedNew = normalizeCategoryName(newName);
  if (!normalizedNew) {
    return { tools, updatedCount: 0 };
  }

  let updatedCount = 0;
  const next = tools.map((tool) => {
    if (folderNamesEqual(tool.category, oldName)) {
      updatedCount++;
      return applyToolCategory(tool, normalizedNew);
    }
    return tool;
  });

  return { tools: next, updatedCount };
};

export const deleteFolderFromTools = (
  tools: ManagementTool[],
  folderName: string
): { tools: ManagementTool[]; reclassifiedCount: number } => {
  let reclassifiedCount = 0;
  const next = tools.map((tool) => {
    if (folderNamesEqual(tool.category, folderName)) {
      reclassifiedCount++;
      return applyToolCategory(tool, undefined);
    }
    return tool;
  });

  return { tools: next, reclassifiedCount };
};

export const findDuplicateToolIds = (tools: ManagementTool[]): string[] => {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const tool of tools) {
    if (seen.has(tool.id)) {
      duplicates.add(tool.id);
    } else {
      seen.add(tool.id);
    }
  }
  return Array.from(duplicates);
};
