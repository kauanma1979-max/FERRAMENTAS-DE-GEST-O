
import React, { useState, useEffect, useCallback } from 'react';
import Header from './components/Header';
import ToolCard from './components/ToolCard';
import EditModal from './components/EditModal';
import ConfirmModal from './components/ConfirmModal';
import ToastContainer from './components/ToastContainer';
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

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      setTools(JSON.parse(saved));
    } else {
      setTools(DEFAULT_TOOLS);
    }
  }, []);

  useEffect(() => {
    if (tools.length > 0) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tools));
    }
  }, [tools]);

  const addToast = useCallback((message: string, type: ToastType = 'info') => {
    const id = Math.random().toString(36).substr(2, 9);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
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
    setIsEditModalOpen(false);
  };

  const handleConfirmDelete = () => {
    if (toolToDelete) {
      setTools((prev) => prev.filter((t) => t.id !== toolToDelete));
      addToast('Ferramenta removida.', 'info');
      setToolToDelete(null);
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
    reader.onload = (e) => {
      try {
        const content = e.target?.result as string;
        const importedTools = JSON.parse(content);
        if (Array.isArray(importedTools)) {
          setTools(importedTools);
          addToast('Ferramentas restauradas!', 'success');
        } else {
          throw new Error('Formato inválido');
        }
      } catch (err) {
        addToast('Erro ao importar arquivo JSON.', 'error');
      }
    };
    reader.readAsText(file);
  };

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

  const handleDragEnd = () => setDraggedIndex(null);

  return (
    <div className="min-h-screen mesh-gradient-light pb-20">
      <Header 
        onAdd={handleAddTool} 
        onExport={handleExport}
        onImport={handleImport}
      />

      <main className="container mx-auto px-4 py-12">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
          {tools.map((tool, index) => (
            <div
              key={tool.id}
              draggable
              onDragStart={() => handleDragStart(index)}
              onDragOver={(e) => handleDragOver(e, index)}
              onDragEnd={handleDragEnd}
              className={`${draggedIndex === index ? 'opacity-40 scale-95' : 'opacity-100'} transition-all duration-300 h-full`}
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
            className="group glass-effect rounded-3xl p-6 min-h-[220px] flex flex-col items-center justify-center border-dashed border-2 border-black/10 hover:border-cyan-400 hover:bg-cyan-50/50 transition-all duration-500"
          >
            <div className="w-16 h-16 rounded-full bg-black/5 flex items-center justify-center mb-4 group-hover:scale-110 group-hover:bg-cyan-400 group-hover:text-white transition-all shadow-inner">
              <i className="fa-solid fa-plus text-2xl text-black/40 group-hover:text-white"></i>
            </div>
            <span className="text-black/40 font-bold text-xs group-hover:text-cyan-500 uppercase tracking-widest text-center px-2">Nova Ferramenta</span>
          </button>
        </div>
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
