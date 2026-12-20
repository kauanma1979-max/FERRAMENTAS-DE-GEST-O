import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Header from './components/Header';
import ToolCard from './components/ToolCard';
import CategoryCard from './components/CategoryCard';
import EditModal from './components/EditModal';
import ConfirmModal from './components/ConfirmModal';
import ToastContainer from './components/ToastContainer';
import DriveBackupSection from './components/DriveBackupSection';
import FolderBar from './components/FolderBar';
import FolderModal from './components/FolderModal';
import MoveToolModal from './components/MoveToolModal';
import { parseBackupJsonContent } from './services/driveSync';
import { safeSavePrimaryToolsToLocalStorage } from './services/localBackupStorage';
import {
  createDragAutoScrollController,
  DragAutoScrollController,
} from './services/dragAutoScroll';
import {
  ALL_TOOLS_VIEW,
  applyToolCategory,
  deleteFolderFromTools,
  filterToolsByView,
  findDuplicateToolIds,
  folderNamesEqual,
  getDerivedFolders,
  getFolderGroups,
  moveToolToFolder,
  normalizeCategoryName,
  renameFolderInTools,
  reorderFoldersByName,
  reorderToolsById,
  UNCATEGORIZED_VIEW,
} from './services/folderUtils';
import { ManagementTool, ToastMessage, ToastType } from './types';
import { useTheme } from './services/themeContext';

const STORAGE_KEY = 'mgmt_hub_tools_v2';
const DRAG_TOOL_PREFIX = 'fg_tool:';
const DRAG_FOLDER_PREFIX = 'fg_folder:';

const DEFAULT_TOOLS: ManagementTool[] = [
  { id: '1', name: 'Notion', url: 'https://notion.so', icon: 'fa-brands fa-notion', color: '#000000' },
  { id: '2', name: 'Trello', url: 'https://trello.com', icon: 'fa-brands fa-trello', color: '#0079bf' },
  { id: '3', name: 'Slack', url: 'https://slack.com', icon: 'fa-brands fa-slack', color: '#7e22ce' },
];

type PageView = 'home' | 'category';

const App: React.FC = () => {
  const { isDark } = useTheme();
  const [tools, setTools] = useState<ManagementTool[]>([]);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [editingTool, setEditingTool] = useState<ManagementTool | null>(null);
  const [toolToDelete, setToolToDelete] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [isToolsLoaded, setIsToolsLoaded] = useState(false);
  const [hasSavedLocalData, setHasSavedLocalData] = useState(false);
  const [localMutationVersion, setLocalMutationVersion] = useState(0);

  // Navegação e modo de organização
  const [pageView, setPageView] = useState<PageView>('home');
  const [activeView, setActiveView] = useState<string>(ALL_TOOLS_VIEW);
  const [isEditMode, setIsEditMode] = useState(false);

  // Estado de Drag & Drop (IDs permanentes + categorias)
  const [draggedToolId, setDraggedToolId] = useState<string | null>(null);
  const [draggedFolderName, setDraggedFolderName] = useState<string | null>(null);
  const [dragOverToolId, setDragOverToolId] = useState<string | null>(null);
  const [dragOverFolderTarget, setDragOverFolderTarget] = useState<string | null>(null);

  // Pastas vazias criadas apenas na sessão (não exigem nova chave no localStorage)
  const [sessionEmptyFolders, setSessionEmptyFolders] = useState<string[]>([]);
  const [folderModalState, setFolderModalState] = useState<{
    isOpen: boolean;
    mode: 'create' | 'rename';
    targetName?: string;
  }>({ isOpen: false, mode: 'create' });
  const [folderToDelete, setFolderToDelete] = useState<string | null>(null);
  const [toolToMove, setToolToMove] = useState<ManagementTool | null>(null);

  // Controlador único de rolagem automática nas extremidades durante arraste
  const autoScrollRef = useRef<DragAutoScrollController | null>(null);
  if (!autoScrollRef.current) {
    autoScrollRef.current = createDragAutoScrollController({
      edgeThresholdPx: 96,
      maxSpeedPxPerFrame: 22,
      minSpeedPxPerFrame: 4,
    });
  }

  useEffect(() => {
    const controller = autoScrollRef.current;
    return () => {
      controller?.stop();
    };
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setTools(parsed);
          setHasSavedLocalData(true);
        } else {
          setTools(DEFAULT_TOOLS);
        }
      } catch {
        setTools(DEFAULT_TOOLS);
      }
    } else {
      setTools(DEFAULT_TOOLS);
    }
    setIsToolsLoaded(true);
  }, []);

  const addToast = useCallback((message: string, type: ToastType = 'info') => {
    const id = Math.random().toString(36).substr(2, 9);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  }, []);

  useEffect(() => {
    if (isToolsLoaded && tools.length > 0) {
      const res = safeSavePrimaryToolsToLocalStorage(
        STORAGE_KEY,
        JSON.stringify(tools)
      );
      if (!res.ok) {
        addToast(
          res.quotaExceeded
            ? 'Armazenamento local cheio. Exporte o JSON ou sincronize com o Drive para não perder alterações.'
            : 'Não foi possível salvar os dados localmente.',
          'error'
        );
      }
    }
  }, [tools, isToolsLoaded, addToast]);

  const { folders, uncategorizedCount, totalCount } = useMemo(
    () => getDerivedFolders(tools, sessionEmptyFolders),
    [tools, sessionEmptyFolders]
  );

  const folderNames = useMemo(() => folders.map((f) => f.name), [folders]);

  const folderGroups = useMemo(
    () => getFolderGroups(tools, sessionEmptyFolders),
    [tools, sessionEmptyFolders]
  );

  const filteredTools = useMemo(
    () => filterToolsByView(tools, activeView),
    [tools, activeView]
  );

  // Remove pastas temporárias vazias assim que algum cartão passa a pertencer a elas
  useEffect(() => {
    if (sessionEmptyFolders.length === 0) return;
    const populated = sessionEmptyFolders.filter((sf) =>
      tools.some((t) => folderNamesEqual(t.category, sf))
    );
    if (populated.length > 0) {
      setSessionEmptyFolders((prev) =>
        prev.filter((sf) => !populated.some((p) => folderNamesEqual(p, sf)))
      );
    }
  }, [tools, sessionEmptyFolders]);

  const clearDragState = useCallback(() => {
    autoScrollRef.current?.stop();
    setDraggedToolId(null);
    setDraggedFolderName(null);
    setDragOverToolId(null);
    setDragOverFolderTarget(null);
  }, []);

  const handleGoHome = useCallback(() => {
    clearDragState();
    setPageView('home');
    setActiveView(ALL_TOOLS_VIEW);
  }, [clearDragState]);

  const handleOpenCategory = useCallback(
    (view: string) => {
      clearDragState();
      setActiveView(view);
      setPageView('category');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [clearDragState]
  );

  const handleToggleEditMode = useCallback(() => {
    clearDragState();
    setIsEditMode((prev) => {
      const next = !prev;
      if (next) {
        addToast('Modo de edição ativo: arraste categorias ou links para organizar.', 'info');
      } else {
        addToast('Organização concluída e salva automaticamente.', 'success');
      }
      return next;
    });
  }, [clearDragState, addToast]);

  const handleAddTool = () => {
    setEditingTool(null);
    setIsEditModalOpen(true);
  };

  const handleEditTool = (tool: ManagementTool) => {
    setEditingTool(tool);
    setIsEditModalOpen(true);
  };

  const handleDeleteClick = (id: string) => {
    setToolToDelete(id);
    setIsConfirmModalOpen(true);
  };

  const handleSaveTool = (toolData: Partial<ManagementTool>) => {
    const normalizedCat = normalizeCategoryName(toolData.category);
    if (editingTool) {
      setTools((prev) =>
        prev.map((t) =>
          t.id === editingTool.id
            ? applyToolCategory({ ...t, ...toolData, id: t.id }, normalizedCat || undefined)
            : t
        )
      );
      addToast('Ferramenta atualizada!', 'success');
    } else {
      const baseTool: ManagementTool = {
        id: Math.random().toString(36).substr(2, 9),
        name: toolData.name || 'Nova Ferramenta',
        url: toolData.url || '#',
        icon: toolData.icon || 'fa-solid fa-link',
        image: toolData.image,
        color: toolData.color || '#00f2ff',
      };
      const newTool = applyToolCategory(baseTool, normalizedCat || undefined);
      setTools((prev) => [...prev, newTool]);
      addToast('Ferramenta adicionada!', 'success');
    }
    setHasSavedLocalData(true);
    setLocalMutationVersion((v) => v + 1);
    setIsEditModalOpen(false);
  };

  const handleConfirmDelete = () => {
    if (toolToDelete) {
      setTools((prev) => prev.filter((t) => t.id !== toolToDelete));
      addToast('Ferramenta removida.', 'info');
      setToolToDelete(null);
      setHasSavedLocalData(true);
      setLocalMutationVersion((v) => v + 1);
    }
    setIsConfirmModalOpen(false);
  };

  const handleMoveToolToFolder = useCallback(
    (toolId: string, targetFolder: string) => {
      const res = moveToolToFolder(tools, toolId, targetFolder);
      if (!res.changed) return;
      const movedLabel =
        targetFolder === UNCATEGORIZED_VIEW
          ? 'Sem categoria'
          : normalizeCategoryName(targetFolder);
      setTools(res.tools);
      setHasSavedLocalData(true);
      setLocalMutationVersion((v) => v + 1);
      addToast(`Link movido para "${movedLabel}".`, 'success');
    },
    [tools, addToast]
  );

  const handleReorderFolders = useCallback(
    (sourceFolder: string, targetFolder: string) => {
      const res = reorderFoldersByName(
        tools,
        sourceFolder,
        targetFolder,
        sessionEmptyFolders
      );
      if (!res.changed) return;
      setTools(res.tools);
      setSessionEmptyFolders(res.sessionEmptyFolders);
      setHasSavedLocalData(true);
      setLocalMutationVersion((v) => v + 1);
      addToast(`Ordem das categorias atualizada.`, 'success');
    },
    [tools, sessionEmptyFolders, addToast]
  );

  const handleMoveFolderByOffset = useCallback(
    (folderName: string, direction: 'prev' | 'next') => {
      const idx = folderNames.findIndex((n) => folderNamesEqual(n, folderName));
      const targetIdx = direction === 'prev' ? idx - 1 : idx + 1;
      if (idx === -1 || targetIdx < 0 || targetIdx >= folderNames.length) return;
      handleReorderFolders(folderName, folderNames[targetIdx]);
    },
    [folderNames, handleReorderFolders]
  );

  const handleOpenCreateFolder = () => {
    setFolderModalState({ isOpen: true, mode: 'create' });
  };

  const handleOpenRenameFolder = (folderName: string) => {
    setFolderModalState({ isOpen: true, mode: 'rename', targetName: folderName });
  };

  const handleFolderModalConfirm = (submittedName: string) => {
    if (folderModalState.mode === 'create') {
      setSessionEmptyFolders((prev) =>
        prev.some((f) => folderNamesEqual(f, submittedName)) ? prev : [...prev, submittedName]
      );
      setFolderModalState({ isOpen: false, mode: 'create' });
      addToast(
        `Pasta "${submittedName}" criada! Arraste um link para ela para salvá-la permanentemente.`,
        'info'
      );
      return;
    }

    const oldName = folderModalState.targetName;
    if (!oldName) {
      setFolderModalState({ isOpen: false, mode: 'create' });
      return;
    }

    const res = renameFolderInTools(tools, oldName, submittedName);
    setTools(res.tools);
    setSessionEmptyFolders((prev) =>
      prev.map((sf) => (folderNamesEqual(sf, oldName) ? submittedName : sf))
    );
    if (folderNamesEqual(activeView, oldName)) {
      setActiveView(submittedName);
    }
    if (res.updatedCount > 0) {
      setHasSavedLocalData(true);
      setLocalMutationVersion((v) => v + 1);
    }
    setFolderModalState({ isOpen: false, mode: 'create' });
    addToast(`Pasta renomeada para "${submittedName}".`, 'success');
  };

  const handleConfirmDeleteFolder = () => {
    if (!folderToDelete) return;
    const targetName = folderToDelete;
    const res = deleteFolderFromTools(tools, targetName);
    setTools(res.tools);
    setSessionEmptyFolders((prev) =>
      prev.filter((sf) => !folderNamesEqual(sf, targetName))
    );
    if (folderNamesEqual(activeView, targetName)) {
      setActiveView(res.reclassifiedCount > 0 ? UNCATEGORIZED_VIEW : ALL_TOOLS_VIEW);
    }
    if (res.reclassifiedCount > 0) {
      setHasSavedLocalData(true);
      setLocalMutationVersion((v) => v + 1);
    }
    setFolderToDelete(null);
    addToast(
      res.reclassifiedCount > 0
        ? `Pasta excluída. ${res.reclassifiedCount} link(s) movido(s) para "Sem categoria".`
        : 'Pasta vazia removida.',
      'info'
    );
  };

  const handleExport = () => {
    const dataStr = JSON.stringify(tools, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `backup_gestao_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    addToast('Backup concluído com sucesso!', 'success');
  };

  const handleImport = (file: File) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const content = e.target?.result as string;
        const parsed = await parseBackupJsonContent(content);
        const dupIds = findDuplicateToolIds(parsed.tools);
        setTools(parsed.tools);
        setHasSavedLocalData(true);
        setLocalMutationVersion((v) => v + 1);
        if (
          activeView !== ALL_TOOLS_VIEW &&
          activeView !== UNCATEGORIZED_VIEW &&
          !parsed.tools.some((t) => folderNamesEqual(t.category, activeView))
        ) {
          setActiveView(ALL_TOOLS_VIEW);
        }
        addToast(
          dupIds.length > 0
            ? `Ferramentas restauradas (aviso: ${dupIds.length} ID(s) duplicado(s) no JSON).`
            : 'Ferramentas restauradas!',
          dupIds.length > 0 ? 'info' : 'success'
        );
      } catch (err) {
        addToast(
          err instanceof Error ? err.message : 'Erro ao importar arquivo JSON.',
          'error'
        );
      }
    };
    reader.readAsText(file);
  };

  const handleRestoreFromDrive = useCallback(
    (restoredTools: ManagementTool[]) => {
      setTools(restoredTools);
      setHasSavedLocalData(true);
      if (
        activeView !== ALL_TOOLS_VIEW &&
        activeView !== UNCATEGORIZED_VIEW &&
        !restoredTools.some((t) => folderNamesEqual(t.category, activeView))
      ) {
        setActiveView(ALL_TOOLS_VIEW);
      }
      if (restoredTools.length > 0) {
        const res = safeSavePrimaryToolsToLocalStorage(
          STORAGE_KEY,
          JSON.stringify(restoredTools)
        );
        if (!res.ok) {
          addToast(
            res.quotaExceeded
              ? 'Armazenamento local no limite ao salvar dados restaurados. Exporte o JSON por segurança.'
              : 'Erro ao persistir dados restaurados localmente.',
            'error'
          );
        }
      }
    },
    [addToast, activeView]
  );

  // Leitura segura do payload de drag (distingue categoria vs link)
  const parseDragPayload = (
    e: React.DragEvent
  ): { kind: 'tool' | 'folder' | 'none'; id: string } => {
    const raw = e.dataTransfer?.getData('text/plain') || '';
    if (raw.startsWith(DRAG_TOOL_PREFIX)) {
      return { kind: 'tool', id: raw.slice(DRAG_TOOL_PREFIX.length) };
    }
    if (raw.startsWith(DRAG_FOLDER_PREFIX)) {
      return { kind: 'folder', id: raw.slice(DRAG_FOLDER_PREFIX.length) };
    }
    if (draggedToolId) return { kind: 'tool', id: draggedToolId };
    if (draggedFolderName) return { kind: 'folder', id: draggedFolderName };
    if (raw) return { kind: 'tool', id: raw };
    return { kind: 'none', id: '' };
  };

  // Drag de Cartões (somente ativo em Modo de Edição)
  const handleCardDragStart = (e: React.DragEvent, toolId: string) => {
    if (!isEditMode) {
      e.preventDefault();
      return;
    }
    setDraggedFolderName(null);
    setDraggedToolId(toolId);
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/plain', `${DRAG_TOOL_PREFIX}${toolId}`);
    } catch {
      // Mantido pelo estado draggedToolId
    }
    autoScrollRef.current?.start();
    autoScrollRef.current?.updatePointer(e.clientY);
  };

  const handleCardDragOver = (e: React.DragEvent, targetToolId: string) => {
    if (!isEditMode) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    autoScrollRef.current?.updatePointer(e.clientY);
    if (draggedToolId && draggedToolId !== targetToolId && dragOverToolId !== targetToolId) {
      setDragOverToolId(targetToolId);
    }
  };

  const handleCardDragLeave = (e: React.DragEvent, targetToolId: string) => {
    const related = e.relatedTarget as Node | null;
    if (related && e.currentTarget.contains(related)) return;
    if (dragOverToolId === targetToolId) {
      setDragOverToolId(null);
    }
  };

  const handleCardDrop = (e: React.DragEvent, targetToolId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const payload = parseDragPayload(e);
    if (payload.kind !== 'tool' || !payload.id || payload.id === targetToolId) {
      clearDragState();
      return;
    }

    const syncCat = pageView === 'home' || activeView === ALL_TOOLS_VIEW;
    const res = reorderToolsById(tools, payload.id, targetToolId, {
      syncCategoryWithTarget: syncCat,
    });
    if (res.changed) {
      setTools(res.tools);
      setHasSavedLocalData(true);
      setLocalMutationVersion((v) => v + 1);
      if (res.movedCategory) {
        const destLabel =
          res.movedCategory === UNCATEGORIZED_VIEW
            ? 'Sem categoria'
            : res.movedCategory;
        addToast(`Link movido para "${destLabel}".`, 'success');
      }
    }
    clearDragState();
  };

  // Drag de Categorias (somente ativo em Modo de Edição)
  const handleCategoryDragStart = (e: React.DragEvent, folderName: string) => {
    if (!isEditMode) {
      e.preventDefault();
      return;
    }
    setDraggedToolId(null);
    setDraggedFolderName(folderName);
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/plain', `${DRAG_FOLDER_PREFIX}${folderName}`);
    } catch {
      // Mantido pelo estado draggedFolderName
    }
    autoScrollRef.current?.start();
    autoScrollRef.current?.updatePointer(e.clientY);
  };

  const handleCategoryCardDragOver = (e: React.DragEvent, targetFolder: string) => {
    if (!isEditMode) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    autoScrollRef.current?.updatePointer(e.clientY);
    if (dragOverFolderTarget !== targetFolder) {
      setDragOverFolderTarget(targetFolder);
    }
  };

  const handleCategoryCardDragLeave = (e: React.DragEvent, targetFolder: string) => {
    const related = e.relatedTarget as Node | null;
    if (related && e.currentTarget.contains(related)) return;
    if (dragOverFolderTarget === targetFolder) {
      setDragOverFolderTarget(null);
    }
  };

  const handleCategoryCardDrop = (e: React.DragEvent, targetFolder: string) => {
    e.preventDefault();
    e.stopPropagation();
    const payload = parseDragPayload(e);
    if (payload.kind === 'tool' && payload.id) {
      handleMoveToolToFolder(payload.id, targetFolder);
    } else if (
      payload.kind === 'folder' &&
      payload.id &&
      targetFolder !== UNCATEGORIZED_VIEW
    ) {
      handleReorderFolders(payload.id, targetFolder);
    }
    clearDragState();
  };

  const handleDropOnFolder = (targetFolder: string, e: React.DragEvent) => {
    const payload = parseDragPayload(e);
    if (payload.kind === 'tool' && payload.id) {
      handleMoveToolToFolder(payload.id, targetFolder);
    } else if (
      payload.kind === 'folder' &&
      payload.id &&
      targetFolder !== UNCATEGORIZED_VIEW
    ) {
      handleReorderFolders(payload.id, targetFolder);
    }
    clearDragState();
  };

  const handleGroupHeaderDragOver = (e: React.DragEvent, targetFolder: string) => {
    if (!isEditMode) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    autoScrollRef.current?.updatePointer(e.clientY);
    if (dragOverFolderTarget !== targetFolder) {
      setDragOverFolderTarget(targetFolder);
    }
  };

  const handleGroupHeaderDragLeave = (e: React.DragEvent, targetFolder: string) => {
    const related = e.relatedTarget as Node | null;
    if (related && e.currentTarget.contains(related)) return;
    if (dragOverFolderTarget === targetFolder) {
      setDragOverFolderTarget(null);
    }
  };

  const renderToolGrid = (list: ManagementTool[], showAddButton: boolean) => (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-5">
      {list.map((tool) => (
        <div
          key={tool.id}
          draggable={isEditMode}
          onDragStart={(e) => handleCardDragStart(e, tool.id)}
          onDragOver={(e) => handleCardDragOver(e, tool.id)}
          onDragLeave={(e) => handleCardDragLeave(e, tool.id)}
          onDrop={(e) => handleCardDrop(e, tool.id)}
          onDragEnd={clearDragState}
          className={`${
            draggedToolId === tool.id
              ? 'opacity-40 scale-95 rounded-2xl'
              : 'opacity-100'
          } transition-all duration-150 w-full`}
        >
          <ToolCard
            tool={tool}
            onEdit={() => handleEditTool(tool)}
            onDelete={() => handleDeleteClick(tool.id)}
            onMove={() => setToolToMove(tool)}
            isEditMode={isEditMode}
            isDragging={draggedToolId === tool.id}
            isDropTarget={
              isEditMode &&
              draggedToolId !== null &&
              dragOverToolId === tool.id &&
              draggedToolId !== tool.id
            }
          />
        </div>
      ))}

      {showAddButton && (
        <button
          type="button"
          onClick={handleAddTool}
          className={`group rounded-2xl p-3 sm:p-4 aspect-square w-full flex flex-col items-center justify-center border-dashed border-2 transition-all duration-150 ${
            isDark
              ? 'bg-white/[0.04] hover:bg-teal-500/10 border-white/20 hover:border-teal-400/60 backdrop-blur-md'
              : 'bg-white/80 hover:bg-white border-black/50 hover:border-black shadow-[3px_3px_0px_rgba(0,0,0,0.2)]'
          }`}
        >
          <div
            className={`w-10 h-10 sm:w-12 sm:h-12 rounded-full flex items-center justify-center mb-2 transition-transform group-hover:scale-105 ${
              isDark
                ? 'bg-teal-500/15 border border-teal-400/40 group-hover:bg-teal-500/25'
                : 'bg-[#F8C34D] border-2 border-black'
            }`}
          >
            <i className={`fa-solid fa-plus text-lg ${isDark ? 'text-teal-300' : 'text-black'}`}></i>
          </div>
          <span
            className={`font-black text-[10px] sm:text-xs uppercase tracking-wider text-center px-1 ${
              isDark ? 'text-slate-200 group-hover:text-white' : 'text-black'
            }`}
          >
            Nova Ferramenta
          </span>
        </button>
      )}
    </div>
  );

  const defaultCategoryForNewTool =
    pageView === 'category' &&
    activeView !== ALL_TOOLS_VIEW &&
    activeView !== UNCATEGORIZED_VIEW
      ? activeView
      : '';

  const currentCategoryTitle =
    activeView === ALL_TOOLS_VIEW
      ? 'Todas as ferramentas'
      : activeView === UNCATEGORIZED_VIEW
        ? 'Sem categoria'
        : activeView;

  const showUncategorizedHomeCard = uncategorizedCount > 0 || folders.length === 0;

  return (
    <div
      className={`min-h-screen mesh-gradient-light flex flex-col ${
        isDark ? 'text-slate-100' : 'text-black'
      }`}
    >
      <Header
        onAdd={handleAddTool}
        onExport={handleExport}
        onImport={handleImport}
        onGoHome={handleGoHome}
      />

      <main className="container mx-auto px-4 py-6 sm:py-8 flex-1 max-w-6xl w-full">
        {/* Barra principal de ações: Editar Organização / Concluir / Nova pasta / Voltar */}
        <div className="mb-6 sm:mb-8 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {pageView === 'category' && (
              <button
                type="button"
                onClick={handleGoHome}
                className={`inline-flex items-center gap-2 font-black text-xs sm:text-sm uppercase tracking-wider px-4 py-2.5 rounded-xl transition-all ${
                  isDark
                    ? 'bg-white/[0.06] hover:bg-white/[0.12] text-slate-100 border border-white/15 backdrop-blur-md active:scale-[0.99]'
                    : 'bg-white hover:bg-gray-100 text-black border-2 border-black shadow-[3px_3px_0px_#111111] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none'
                }`}
              >
                <i
                  className={`fa-solid fa-arrow-left ${isDark ? 'text-teal-300' : 'text-black'}`}
                  aria-hidden="true"
                ></i>
                <span>Voltar à página inicial</span>
              </button>
            )}

            {pageView === 'home' && !isEditMode && (
              <span
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider ${
                  isDark
                    ? 'bg-[rgba(13,18,28,0.72)] backdrop-blur-md border border-white/12 text-slate-200'
                    : 'bg-white/85 border-2 border-black text-black'
                }`}
              >
                <i
                  className={`fa-solid fa-folder-tree ${isDark ? 'text-teal-300' : 'text-black'}`}
                  aria-hidden="true"
                ></i>
                <span>
                  {folders.length}{' '}
                  {folders.length === 1 ? 'categoria' : 'categorias'} • {totalCount}{' '}
                  {totalCount === 1 ? 'link' : 'links'}
                </span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleOpenCreateFolder}
              className={`inline-flex items-center gap-2 font-black text-xs sm:text-sm uppercase tracking-wider px-4 py-2.5 rounded-xl transition-all ${
                isDark
                  ? 'bg-white/[0.06] hover:bg-white/[0.12] text-slate-100 border border-white/15 backdrop-blur-md active:scale-[0.99]'
                  : 'bg-white hover:bg-gray-100 text-black border-2 border-black shadow-[3px_3px_0px_#111111] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none'
              }`}
            >
              <i
                className={`fa-solid fa-folder-plus ${isDark ? 'text-purple-300' : 'text-black'}`}
                aria-hidden="true"
              ></i>
              <span>+ Nova pasta</span>
            </button>

            <button
              type="button"
              onClick={handleToggleEditMode}
              className={`inline-flex items-center gap-2 font-black text-xs sm:text-sm uppercase tracking-wider px-5 py-2.5 rounded-xl transition-all ${
                isDark
                  ? isEditMode
                    ? 'bg-emerald-500/90 hover:bg-emerald-500 text-slate-950 border border-emerald-300/60 shadow-[0_0_20px_rgba(16,185,129,0.28)] active:scale-[0.99]'
                    : 'bg-gradient-to-r from-teal-500/90 to-emerald-500/90 hover:from-teal-400 hover:to-emerald-400 text-slate-950 border border-teal-300/50 shadow-[0_0_20px_rgba(20,184,166,0.24)] active:scale-[0.99]'
                  : isEditMode
                    ? 'bg-emerald-500 hover:bg-emerald-600 text-white border-2 border-black shadow-[3px_3px_0px_#111111] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none'
                    : 'bg-black hover:bg-gray-900 text-white border-2 border-black shadow-[3px_3px_0px_#111111] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none'
              }`}
            >
              <i
                className={`fa-solid ${isEditMode ? 'fa-check' : 'fa-pen-ruler'}`}
                aria-hidden="true"
              ></i>
              <span>
                {isEditMode ? 'Concluir organização' : 'Editar organização'}
              </span>
            </button>
          </div>
        </div>

        {/* Faixa de aviso clara quando em Modo de Edição */}
        {isEditMode && (
          <div
            role="status"
            className={`mb-6 rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              isDark
                ? 'brutalist-card-sm border-teal-400/35'
                : 'bg-white border-[3px] border-black shadow-[4px_4px_0px_#111111]'
            }`}
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                  isDark
                    ? 'bg-teal-500/20 border border-teal-400/45 text-teal-300'
                    : 'bg-cyan-400 border-2 border-black text-black'
                }`}
              >
                <i className="fa-solid fa-up-down-left-right text-sm" aria-hidden="true"></i>
              </div>
              <div>
                <p
                  className={`text-sm font-black uppercase tracking-tight ${
                    isDark ? 'text-white' : 'text-black'
                  }`}
                >
                  Modo de edição ativo
                </p>
                <p
                  className={`text-xs font-semibold leading-relaxed ${
                    isDark ? 'text-slate-300' : 'text-black/70'
                  }`}
                >
                  Arraste categorias para reordená-las ou arraste links até qualquer pasta (a página rola automaticamente nas extremidades). Tudo é salvo automaticamente.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleToggleEditMode}
              className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex-shrink-0 transition-colors ${
                isDark
                  ? 'bg-emerald-500/90 hover:bg-emerald-400 text-slate-950 border border-emerald-300/50'
                  : 'bg-black hover:bg-gray-900 text-white border-2 border-black'
              }`}
            >
              Concluir
            </button>
          </div>
        )}

        {/* ========== PÁGINA INICIAL (PAINEL DE CATEGORIAS) ========== */}
        {pageView === 'home' && (
          <div className="space-y-10">
            {/* Grade responsiva: 3 cols desktop / 2 cols tablet / 1 col celular */}
            <section aria-label="Categorias">
              {isEditMode && (
                <div className="flex items-center justify-between mb-3">
                  <h2
                    className={`text-sm font-black uppercase tracking-wider ${
                      isDark ? 'text-white' : 'text-black'
                    }`}
                  >
                    Categorias ({folders.length})
                  </h2>
                  <span
                    className={`text-[11px] font-bold ${
                      isDark ? 'text-slate-400' : 'text-black/70'
                    }`}
                  >
                    Arraste para reordenar ou solte links sobre uma pasta
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-7">
                {folders.map((folder, index) => (
                  <CategoryCard
                    key={folder.name.toLowerCase()}
                    name={folder.name}
                    count={folder.count}
                    isEditMode={isEditMode}
                    isDragging={
                      draggedFolderName !== null &&
                      folderNamesEqual(draggedFolderName, folder.name)
                    }
                    isDropTarget={
                      isEditMode &&
                      dragOverFolderTarget !== null &&
                      folderNamesEqual(dragOverFolderTarget, folder.name) &&
                      !folderNamesEqual(draggedFolderName || '', folder.name)
                    }
                    canMovePrev={index > 0}
                    canMoveNext={index < folders.length - 1}
                    onOpen={() => handleOpenCategory(folder.name)}
                    onMovePrev={() => handleMoveFolderByOffset(folder.name, 'prev')}
                    onMoveNext={() => handleMoveFolderByOffset(folder.name, 'next')}
                    onRename={() => handleOpenRenameFolder(folder.name)}
                    onDelete={() => setFolderToDelete(folder.name)}
                    draggable={isEditMode}
                    onDragStart={(e) => handleCategoryDragStart(e, folder.name)}
                    onDragOver={(e) => handleCategoryCardDragOver(e, folder.name)}
                    onDragLeave={(e) => handleCategoryCardDragLeave(e, folder.name)}
                    onDrop={(e) => handleCategoryCardDrop(e, folder.name)}
                    onDragEnd={clearDragState}
                  />
                ))}

                {showUncategorizedHomeCard && (
                  <CategoryCard
                    name="Sem categoria"
                    count={uncategorizedCount}
                    isUncategorized
                    isEditMode={isEditMode}
                    isDropTarget={
                      isEditMode &&
                      draggedToolId !== null &&
                      dragOverFolderTarget === UNCATEGORIZED_VIEW
                    }
                    onOpen={() => handleOpenCategory(UNCATEGORIZED_VIEW)}
                    onDragOver={(e) => handleCategoryCardDragOver(e, UNCATEGORIZED_VIEW)}
                    onDragLeave={(e) => handleCategoryCardDragLeave(e, UNCATEGORIZED_VIEW)}
                    onDrop={(e) => handleCategoryCardDrop(e, UNCATEGORIZED_VIEW)}
                  />
                )}

                <CategoryCard
                  name="Todas as ferramentas"
                  count={totalCount}
                  isSpecialAll
                  isEditMode={false}
                  onOpen={() => handleOpenCategory(ALL_TOOLS_VIEW)}
                />
              </div>
            </section>

            {/* Área completa de organização dos links (apenas no Modo de Edição) */}
            {isEditMode && (
              <section aria-label="Organizar links entre categorias" className="pt-2">
                <FolderBar
                  folders={folders}
                  totalCount={totalCount}
                  uncategorizedCount={uncategorizedCount}
                  activeView={ALL_TOOLS_VIEW}
                  draggedToolId={draggedToolId}
                  dragOverTarget={dragOverFolderTarget}
                  isSticky
                  onSelectView={(v) => handleOpenCategory(v)}
                  onNewFolder={handleOpenCreateFolder}
                  onRenameFolder={handleOpenRenameFolder}
                  onDeleteFolder={(name) => setFolderToDelete(name)}
                  onDragOverFolder={setDragOverFolderTarget}
                  onDropOnFolder={handleDropOnFolder}
                />

                <div className="space-y-8">
                  {folderGroups.map((group) => {
                    const isDropHover =
                      draggedToolId !== null && dragOverFolderTarget === group.key;
                    return (
                      <div
                        key={group.key}
                        onDragOver={(e) => handleGroupHeaderDragOver(e, group.key)}
                        onDragLeave={(e) => handleGroupHeaderDragLeave(e, group.key)}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleDropOnFolder(group.key, e);
                        }}
                        className={`rounded-2xl p-4 sm:p-5 transition-all ${
                          isDark
                            ? isDropHover
                              ? 'border bg-teal-500/15 border-teal-400/70 ring-2 ring-teal-400/40 backdrop-blur-md'
                              : 'border bg-[rgba(13,18,28,0.68)] border-white/12 shadow-[0_8px_28px_rgba(0,0,0,0.4)] backdrop-blur-md'
                            : isDropHover
                              ? 'border-2 bg-cyan-50 border-cyan-600 ring-2 ring-cyan-400/70'
                              : 'border-2 bg-white/75 border-black shadow-[4px_4px_0px_#111111]'
                        }`}
                      >
                        <div
                          className={`flex items-center justify-between gap-2 mb-4 pb-2 ${
                            isDark ? 'border-b border-white/10' : 'border-b-2 border-black/15'
                          }`}
                        >
                          <div
                            className={`inline-flex items-center gap-2 text-sm font-black uppercase tracking-tight ${
                              isDark ? 'text-white' : 'text-black'
                            }`}
                          >
                            <i
                              className={`fa-solid ${
                                group.isUncategorized
                                  ? isDark
                                    ? 'fa-inbox text-slate-400'
                                    : 'fa-inbox text-black/60'
                                  : isDark
                                    ? 'fa-folder-open text-teal-300'
                                    : 'fa-folder-open text-black'
                              }`}
                              aria-hidden="true"
                            />
                            <span>{group.label}</span>
                            <span
                              className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-md border ${
                                isDark
                                  ? 'text-teal-200 bg-teal-500/15 border-teal-400/35'
                                  : 'text-black bg-[#F8C34D] border-black/40'
                              }`}
                            >
                              {group.tools.length}
                            </span>
                          </div>
                          {isDropHover && (
                            <span
                              className={`text-[11px] font-black uppercase ${
                                isDark ? 'text-teal-300' : 'text-cyan-800'
                              }`}
                            >
                              Soltar aqui
                            </span>
                          )}
                        </div>

                        {group.tools.length > 0 ? (
                          renderToolGrid(group.tools, false)
                        ) : (
                          <div
                            className={`rounded-xl border border-dashed px-4 py-6 text-center text-xs font-bold ${
                              isDark
                                ? 'border-white/20 bg-white/[0.03] text-slate-400'
                                : 'border-2 border-black/25 bg-white/70 text-black/55'
                            }`}
                          >
                            Arraste um link para cá para colocá-lo em "{group.label}".
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {/* ========== PÁGINA INTERNA DA CATEGORIA / TODAS AS FERRAMENTAS ========== */}
        {pageView === 'category' && (
          <div className="space-y-6">
            <div className="brutalist-card-sm rounded-2xl px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${
                    isDark
                      ? 'bg-teal-500/15 border border-teal-400/35 text-teal-300'
                      : 'bg-[#F8C34D] border-2 border-black text-black'
                  }`}
                >
                  <i
                    className={`fa-solid ${
                      activeView === ALL_TOOLS_VIEW
                        ? 'fa-layer-group'
                        : activeView === UNCATEGORIZED_VIEW
                          ? 'fa-inbox'
                          : 'fa-folder-open'
                    } text-lg`}
                    aria-hidden="true"
                  ></i>
                </div>
                <div className="min-w-0">
                  <h2
                    className={`text-xl sm:text-2xl font-black uppercase tracking-tight truncate ${
                      isDark ? 'text-white' : 'text-black'
                    }`}
                  >
                    {currentCategoryTitle}
                  </h2>
                  <p
                    className={`text-xs font-bold uppercase tracking-wider ${
                      isDark ? 'text-slate-400' : 'text-black/60'
                    }`}
                  >
                    {filteredTools.length}{' '}
                    {filteredTools.length === 1 ? 'link' : 'links'}
                  </p>
                </div>
              </div>

              {activeView !== ALL_TOOLS_VIEW && activeView !== UNCATEGORIZED_VIEW && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpenRenameFolder(activeView)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-colors ${
                      isDark
                        ? 'bg-white/[0.06] hover:bg-teal-500/20 hover:border-teal-400/40 hover:text-teal-200 border border-white/15 text-slate-200'
                        : 'bg-gray-100 hover:bg-[#F8C34D] border-2 border-black text-black'
                    }`}
                  >
                    <i className="fa-solid fa-pen text-[11px]" aria-hidden="true"></i>
                    <span>Renomear</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFolderToDelete(activeView)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-colors ${
                      isDark
                        ? 'bg-white/[0.06] hover:bg-red-500/20 hover:border-red-400/40 hover:text-red-200 border border-white/15 text-slate-200'
                        : 'bg-gray-100 hover:bg-red-500 hover:text-white border-2 border-black text-black'
                    }`}
                  >
                    <i className="fa-solid fa-trash text-[11px]" aria-hidden="true"></i>
                    <span>Excluir pasta</span>
                  </button>
                </div>
              )}
            </div>

            {isEditMode && (
              <FolderBar
                folders={folders}
                totalCount={totalCount}
                uncategorizedCount={uncategorizedCount}
                activeView={activeView}
                draggedToolId={draggedToolId}
                dragOverTarget={dragOverFolderTarget}
                isSticky
                onSelectView={(v) => setActiveView(v)}
                onNewFolder={handleOpenCreateFolder}
                onRenameFolder={handleOpenRenameFolder}
                onDeleteFolder={(name) => setFolderToDelete(name)}
                onDragOverFolder={setDragOverFolderTarget}
                onDropOnFolder={handleDropOnFolder}
              />
            )}

            {activeView === ALL_TOOLS_VIEW && folders.length > 0 ? (
              <div className="space-y-8">
                {folderGroups.map((group) => {
                  const isDropHover =
                    isEditMode &&
                    draggedToolId !== null &&
                    dragOverFolderTarget === group.key;
                  return (
                    <section
                      key={group.key}
                      aria-label={`Pasta ${group.label}`}
                      onDragOver={(e) => handleGroupHeaderDragOver(e, group.key)}
                      onDragLeave={(e) => handleGroupHeaderDragLeave(e, group.key)}
                      onDrop={(e) => {
                        if (!isEditMode) return;
                        e.preventDefault();
                        e.stopPropagation();
                        handleDropOnFolder(group.key, e);
                      }}
                      className={`rounded-2xl transition-all ${
                        isDropHover
                          ? isDark
                            ? 'bg-teal-500/15 ring-2 ring-teal-400/60 p-4 -m-2'
                            : 'bg-cyan-50/90 ring-2 ring-cyan-500 p-4 -m-2'
                          : ''
                      }`}
                    >
                      <div
                        className={`flex items-center justify-between gap-2 mb-3 pb-2 ${
                          isDark ? 'border-b border-white/12' : 'border-b-2 border-black/25'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActiveView(group.key)}
                          className={`inline-flex items-center gap-2 text-sm sm:text-base font-black uppercase tracking-tight transition-colors ${
                            isDark
                              ? 'text-white hover:text-teal-300'
                              : 'text-black hover:underline'
                          }`}
                        >
                          <i
                            className={`fa-solid ${
                              group.isUncategorized
                                ? isDark
                                  ? 'fa-inbox text-slate-400'
                                  : 'fa-inbox'
                                : isDark
                                  ? 'fa-folder-open text-teal-300'
                                  : 'fa-folder-open'
                            }`}
                            aria-hidden="true"
                          />
                          <span>{group.label}</span>
                          <span
                            className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-md border ${
                              isDark
                                ? 'text-slate-200 bg-white/10 border-white/15'
                                : 'text-black bg-white border-black/40'
                            }`}
                          >
                            {group.tools.length}
                          </span>
                        </button>
                      </div>

                      {group.tools.length > 0 ? (
                        renderToolGrid(group.tools, false)
                      ) : (
                        <div
                          className={`rounded-2xl border border-dashed px-4 py-6 text-center text-xs font-bold ${
                            isDark
                              ? 'border-white/20 bg-white/[0.03] text-slate-400'
                              : 'border-2 border-black/30 bg-white/70 text-black/60'
                          }`}
                        >
                          Pasta vazia — {isEditMode ? 'arraste um link para cá.' : 'ative "Editar organização" para mover links.'}
                        </div>
                      )}
                    </section>
                  );
                })}

                {renderToolGrid([], true)}
              </div>
            ) : filteredTools.length > 0 ? (
              renderToolGrid(filteredTools, true)
            ) : (
              <div className="space-y-5">
                <div className="brutalist-card-sm rounded-2xl px-6 py-10 text-center">
                  <i
                    className={`fa-solid fa-folder-open text-2xl mb-2 ${
                      isDark ? 'text-slate-500' : 'text-black/40'
                    }`}
                    aria-hidden="true"
                  />
                  <p className={`text-sm font-black ${isDark ? 'text-white' : 'text-black'}`}>
                    {activeView === UNCATEGORIZED_VIEW
                      ? 'Nenhum link sem categoria.'
                      : `A pasta "${activeView}" ainda está vazia.`}
                  </p>
                  <p
                    className={`text-xs font-semibold mt-1 ${
                      isDark ? 'text-slate-400' : 'text-black/60'
                    }`}
                  >
                    {activeView === UNCATEGORIZED_VIEW
                      ? 'Todos os seus links já estão organizados em pastas.'
                      : 'Adicione uma nova ferramenta abaixo ou ative "Editar organização" para mover links existentes.'}
                  </p>
                </div>
                {renderToolGrid([], true)}
              </div>
            )}
          </div>
        )}

        <DriveBackupSection
          tools={tools}
          isToolsLoaded={isToolsLoaded}
          hasSavedLocalData={hasSavedLocalData}
          localMutationVersion={localMutationVersion}
          onRestoreTools={handleRestoreFromDrive}
          onExportLocal={handleExport}
          onImportLocal={handleImport}
          onNotify={addToast}
        />
      </main>

      <EditModal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        onSave={handleSaveTool}
        initialData={editingTool}
        existingFolders={folderNames}
        defaultCategory={defaultCategoryForNewTool}
      />

      <FolderModal
        isOpen={folderModalState.isOpen}
        mode={folderModalState.mode}
        initialName={folderModalState.targetName || ''}
        existingFolders={folderNames}
        onClose={() => setFolderModalState({ isOpen: false, mode: 'create' })}
        onConfirm={handleFolderModalConfirm}
      />

      <MoveToolModal
        isOpen={toolToMove !== null}
        tool={toolToMove}
        folders={folderNames}
        onClose={() => setToolToMove(null)}
        onMove={handleMoveToolToFolder}
      />

      <ConfirmModal
        isOpen={isConfirmModalOpen}
        onClose={() => setIsConfirmModalOpen(false)}
        onConfirm={handleConfirmDelete}
        title="Excluir Ferramenta"
        message="Tem certeza que deseja apagar esta ferramenta?"
      />

      <ConfirmModal
        isOpen={folderToDelete !== null}
        onClose={() => setFolderToDelete(null)}
        onConfirm={handleConfirmDeleteFolder}
        title="Excluir Pasta"
        message={
          folderToDelete
            ? `Tem certeza que deseja excluir a pasta "${folderToDelete}"? Nenhum link será excluído: todos serão movidos para "Sem categoria".`
            : ''
        }
      />

      <ToastContainer toasts={toasts} />

      <footer
        className={`mt-12 py-6 text-center font-black text-xs uppercase tracking-widest ${
          isDark
            ? 'bg-black/40 backdrop-blur-md border-t border-white/10 text-slate-400'
            : 'bg-white/80 border-t-2 border-black text-black'
        }`}
      >
        Ferramentas de Gestão © 2025
      </footer>
    </div>
  );
};

export default App;
