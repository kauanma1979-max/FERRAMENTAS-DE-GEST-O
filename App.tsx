
import React, { useState, useEffect, useCallback } from 'react';
import Header from './components/Header';
import ToolCard from './components/ToolCard';
import EditModal from './components/EditModal';
import ConfirmModal from './components/ConfirmModal';
import ToastContainer from './components/ToastContainer';
import DriveBackupSection from './components/DriveBackupSection';
import { parseBackupJsonContent } from './services/driveSync';
import { safeSavePrimaryToolsToLocalStorage } from './services/localBackupStorage';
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
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [isToolsLoaded, setIsToolsLoaded] = useState(false);
  const [hasSavedLocalData, setHasSavedLocalData] = useState(false);
  const [localMutationVersion, setLocalMutationVersion] = useState(0);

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
    if (editingTool) {
      setTools((prev) => prev.map((t) => (t.id === editingTool.id ? { ...t, ...toolData } : t)));
      addToast('Ferramenta atualizada!', 'success');
    } else {
      const newTool: ManagementTool = {
        id: Math.random().toString(36).substr(2, 9),
        name: toolData.name || 'Nova Ferramenta',
        url: toolData.url || '#',
        icon: toolData.icon || 'fa-solid fa-link',
        image: toolData.image,
        color: toolData.color || '#00f2ff',
      };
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
        setTools(parsed.tools);
        setHasSavedLocalData(true);
        setLocalMutationVersion((v) => v + 1);
        addToast('Ferramentas restauradas!', 'success');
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
    [addToast]
  );

  const handleDragStart = (index: number) => {
    setDraggedIndex(index);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === index) return;
    const newTools = [...tools];
    const item = newTools.splice(draggedIndex, 1)[0];
    newTools.splice(index, 0, item);
    setTools(newTools);
    setDraggedIndex(index);
  };

  const handleDragEnd = () => {
    if (draggedIndex !== null) {
      setHasSavedLocalData(true);
      setLocalMutationVersion((v) => v + 1);
    }
    setDraggedIndex(null);
  };

  return (
    <div className="min-h-screen mesh-gradient-light pb-20">
      <Header 
        onAdd={handleAddTool} 
        onExport={handleExport}
        onImport={handleImport}
      />

      <main className="container mx-auto px-4 py-8 sm:py-12">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-5">
          {tools.map((tool, index) => (
            <div
              key={tool.id}
              draggable
              onDragStart={() => handleDragStart(index)}
              onDragOver={(e) => handleDragOver(e, index)}
              onDragEnd={handleDragEnd}
              className={`${draggedIndex === index ? 'opacity-40 scale-95' : 'opacity-100'} transition-all duration-300 w-full`}
            >
              <ToolCard
                tool={tool}
                onEdit={() => handleEditTool(tool)}
                onDelete={() => handleDeleteClick(tool.id)}
              />
            </div>
          ))}

          <button
            onClick={handleAddTool}
            className="group glass-effect rounded-2xl p-3 sm:p-4 aspect-square w-full flex flex-col items-center justify-center border-dashed border-2 border-black/15 hover:border-black/30 hover:bg-black/5 transition-all duration-200 shadow-sm"
          >
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-black/5 flex items-center justify-center mb-2 group-hover:bg-black/10 transition-colors">
              <i className="fa-solid fa-plus text-xl text-black/50"></i>
            </div>
            <span className="text-black/50 font-bold text-[10px] sm:text-xs uppercase tracking-wider text-center px-1">Nova Ferramenta</span>
          </button>
        </div>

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
      />

      <ConfirmModal
        isOpen={isConfirmModalOpen}
        onClose={() => setIsConfirmModalOpen(false)}
        onConfirm={handleConfirmDelete}
        title="Excluir Ferramenta"
        message="Tem certeza que deseja apagar esta ferramenta?"
      />

      <ToastContainer toasts={toasts} />
      
      <footer className="fixed bottom-0 left-0 right-0 py-6 glass-effect text-center text-black/40 text-xs font-bold uppercase tracking-widest border-t border-black/5">
        Ferramentas de Gestão © 2025
      </footer>
    </div>
  );
};

export default App;
