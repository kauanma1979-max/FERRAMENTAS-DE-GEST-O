
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Header from './components/Header';
import ToolCard from './components/ToolCard';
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
  reorderToolsById,
  UNCATEGORIZED_VIEW,
} from './services/folderUtils';
import { ManagementTool, ToastMessage, ToastType } from './types';

const STORAGE_KEY = 'mgmt_hub_tools_v2';

const DEFAULT_TOOLS: ManagementTool[] = [
  { id: '1', name: 'Notion', url: 'https://notion.so', icon: 'fa-brands fa-notion', color: '#000000' },
  { id: '2', name: 'Trello', url: 'https://trello.com', icon: 'fa-brands fa-trello', color: '#0079bf' },
  { id: '3', name: 'Slack', url: 'https://slack.com', icon: 'fa-brands fa-slack', color: '#7e22ce' },
];

const App: React.FC = () => {
  const [tools, setTools] = useState<ManagementTool[]>([]);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [editingTool, setEditingTool] = useState<ManagementTool | null>(null);
  const [toolToDelete, setToolToDelete] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [draggedToolId, setDraggedToolId] = useState<string | null>(null);
  const [dragOverToolId, setDragOverToolId] = useState<string | null>(null);
  const [dragOverFolderTarget, setDragOverFolderTarget] = useState<string | null>(null);
  const [isToolsLoaded, setIsToolsLoaded] = useState(false);
  const [hasSavedLocalData, setHasSavedLocalData] = useState(false);
  const [localMutationVersion, setLocalMutationVersion] = useState(0);

  // Organização por pastas (derivadas de tool.category + pastas vazias criadas apenas na sessão)
  const [activeView, setActiveView] = useState<string>(ALL_TOOLS_VIEW);
  const [sessionEmptyFolders, setSessionEmptyFolders] = useState<string[]>([]);
  const [folderModalState, setFolderModalState] = useState<{
    isOpen: boolean;
    mode: 'create' | 'rename';
    targetName?: string;
  }>({ isOpen: false, mode: 'create' });
  const [folderToDelete, setFolderToDelete] = useState<string | null>(null);
  const [toolToMove, setToolToMove] = useState<ManagementTool | null>(null);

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
    setDraggedToolId(null);
    setDragOverToolId(null);
    setDragOverFolderTarget(null);
  }, []);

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
      addToast(`Cartão movido para "${movedLabel}".`, 'success');
    },
    [tools, addToast]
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
      setActiveView(submittedName);
      setFolderModalState({ isOpen: false, mode: 'create' });
      addToast(
        `Pasta "${submittedName}" pronta! Arraste um cartão para ela.`,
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
        ? `Pasta excluída. ${res.reclassifiedCount} cartão(ões) movido(s) para "Sem categoria".`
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

  // Drag & Drop baseado em IDs permanentes (nunca índices de posição)
  const handleCardDragStart = (e: React.DragEvent, toolId: string) => {
    setDraggedToolId(toolId);
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/plain', toolId);
    } catch {
      // Fallback mantido pelo estado draggedToolId
    }
  };

  const handleCardDragOver = (e: React.DragEvent, targetToolId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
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
    const sourceId = e.dataTransfer.getData('text/plain') || draggedToolId;
    if (!sourceId || sourceId === targetToolId) {
      clearDragState();
      return;
    }

    const res = reorderToolsById(tools, sourceId, targetToolId, {
      syncCategoryWithTarget: activeView === ALL_TOOLS_VIEW,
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
        addToast(`Cartão movido para "${destLabel}".`, 'success');
      }
    }
    clearDragState();
  };

  const handleDropOnFolder = (targetFolder: string, e: React.DragEvent) => {
    const sourceId = e.dataTransfer.getData('text/plain') || draggedToolId;
    if (sourceId) {
      handleMoveToolToFolder(sourceId, targetFolder);
    }
    clearDragState();
  };

  const handleGroupHeaderDragOver = (e: React.DragEvent, targetFolder: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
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
          draggable
          onDragStart={(e) => handleCardDragStart(e, tool.id)}
          onDragOver={(e) => handleCardDragOver(e, tool.id)}
          onDragLeave={(e) => handleCardDragLeave(e, tool.id)}
          onDrop={(e) => handleCardDrop(e, tool.id)}
          onDragEnd={clearDragState}
          className={`${
            draggedToolId === tool.id
              ? 'opacity-40 scale-95 ring-2 ring-cyan-500 rounded-2xl'
              : 'opacity-100'
          } transition-all duration-200 w-full`}
        >
          <ToolCard
            tool={tool}
            onEdit={() => handleEditTool(tool)}
            onDelete={() => handleDeleteClick(tool.id)}
            onMove={() => setToolToMove(tool)}
            isDropTarget={draggedToolId !== null && dragOverToolId === tool.id && draggedToolId !== tool.id}
          />
        </div>
      ))}

      {showAddButton && (
        <button
          onClick={handleAddTool}
          className="group glass-effect rounded-2xl p-3 sm:p-4 aspect-square w-full flex flex-col items-center justify-center border-dashed border-2 border-black/15 hover:border-black/30 hover:bg-black/5 transition-all duration-200 shadow-sm"
        >
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-black/5 flex items-center justify-center mb-2 group-hover:bg-black/10 transition-colors">
            <i className="fa-solid fa-plus text-xl text-black/50"></i>
          </div>
          <span className="text-black/50 font-bold text-[10px] sm:text-xs uppercase tracking-wider text-center px-1">
            Nova Ferramenta
          </span>
        </button>
      )}
    </div>
  );

  const hasAnyFolder = folders.length > 0;
  const defaultCategoryForNewTool =
    activeView !== ALL_TOOLS_VIEW && activeView !== UNCATEGORIZED_VIEW
      ? activeView
      : '';

  return (
    <div className="min-h-screen mesh-gradient-light pb-20">
      <Header 
        onAdd={handleAddTool} 
        onExport={handleExport}
        onImport={handleImport}
      />

      <main className="container mx-auto px-4 py-8 sm:py-12">
        <FolderBar
          folders={folders}
          totalCount={totalCount}
          uncategorizedCount={uncategorizedCount}
          activeView={activeView}
          draggedToolId={draggedToolId}
          dragOverTarget={dragOverFolderTarget}
          onSelectView={setActiveView}
          onNewFolder={handleOpenCreateFolder}
          onRenameFolder={handleOpenRenameFolder}
          onDeleteFolder={(name) => setFolderToDelete(name)}
          onDragOverFolder={setDragOverFolderTarget}
          onDropOnFolder={handleDropOnFolder}
        />

        {activeView === ALL_TOOLS_VIEW && hasAnyFolder ? (
          <div className="space-y-8">
            {folderGroups.map((group) => {
              const isDropHover =
                draggedToolId !== null && dragOverFolderTarget === group.key;
              return (
                <section
                  key={group.key}
                  aria-label={`Pasta ${group.label}`}
                  onDragOver={(e) => handleGroupHeaderDragOver(e, group.key)}
                  onDragLeave={(e) => handleGroupHeaderDragLeave(e, group.key)}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleDropOnFolder(group.key, e);
                  }}
                  className={`rounded-2xl transition-all ${
                    isDropHover
                      ? 'bg-cyan-50/70 ring-2 ring-cyan-400 p-3 -m-3'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-3 pb-2 border-b border-black/10">
                    <button
                      type="button"
                      onClick={() => setActiveView(group.key)}
                      className="inline-flex items-center gap-2 text-sm font-black text-black uppercase tracking-tight hover:text-cyan-700 transition-colors"
                    >
                      <i
                        className={`fa-solid ${
                          group.isUncategorized ? 'fa-inbox text-black/45' : 'fa-folder-open text-cyan-600'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{group.label}</span>
                      <span className="text-[11px] font-mono font-bold text-black/50 bg-black/5 px-2 py-0.5 rounded-md">
                        {group.tools.length}
                      </span>
                    </button>
                  </div>

                  {group.tools.length > 0 ? (
                    renderToolGrid(group.tools, false)
                  ) : (
                    <div className="rounded-2xl border-2 border-dashed border-black/10 bg-white/50 px-4 py-6 text-center text-xs font-semibold text-black/45">
                      Pasta vazia — arraste um cartão para cá para classificá-lo em "{group.label}".
                    </div>
                  )}
                </section>
              );
            })}

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-5 pt-2">
              <button
                onClick={handleAddTool}
                className="group glass-effect rounded-2xl p-3 sm:p-4 aspect-square w-full flex flex-col items-center justify-center border-dashed border-2 border-black/15 hover:border-black/30 hover:bg-black/5 transition-all duration-200 shadow-sm"
              >
                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-black/5 flex items-center justify-center mb-2 group-hover:bg-black/10 transition-colors">
                  <i className="fa-solid fa-plus text-xl text-black/50"></i>
                </div>
                <span className="text-black/50 font-bold text-[10px] sm:text-xs uppercase tracking-wider text-center px-1">
                  Nova Ferramenta
                </span>
              </button>
            </div>
          </div>
        ) : filteredTools.length > 0 ? (
          renderToolGrid(filteredTools, true)
        ) : (
          <div className="space-y-5">
            <div className="rounded-2xl border-2 border-dashed border-black/15 bg-white/60 px-6 py-10 text-center">
              <i className="fa-solid fa-folder-open text-2xl text-black/30 mb-2" aria-hidden="true" />
              <p className="text-sm font-bold text-black/70">
                {activeView === UNCATEGORIZED_VIEW
                  ? 'Nenhum cartão sem categoria.'
                  : `A pasta "${activeView}" ainda está vazia.`}
              </p>
              <p className="text-xs text-black/50 mt-1">
                {activeView === UNCATEGORIZED_VIEW
                  ? 'Todas as suas ferramentas já estão organizadas em pastas.'
                  : 'Volte para "Todas as ferramentas" e arraste cartões para esta pasta, ou adicione uma nova ferramenta abaixo.'}
              </p>
            </div>
            {renderToolGrid([], true)}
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
            ? `Tem certeza que deseja excluir a pasta "${folderToDelete}"? Nenhum cartão será excluído: todos serão movidos para "Sem categoria".`
            : ''
        }
      />

      <ToastContainer toasts={toasts} />
      
      <footer className="fixed bottom-0 left-0 right-0 py-6 glass-effect text-center text-black/40 text-xs font-bold uppercase tracking-widest border-t border-black/5">
        Ferramentas de Gestão © 2025
      </footer>
    </div>
  );
};

export default App;
