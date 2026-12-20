
import React, { useState, useEffect, useRef } from 'react';
import { ManagementTool } from '../types';

import { normalizeCategoryName } from '../services/folderUtils';

const NEW_FOLDER_OPTION = '__NEW_FOLDER__';

interface EditModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (tool: Partial<ManagementTool>) => void;
  initialData: ManagementTool | null;
  existingFolders?: string[];
  defaultCategory?: string;
}

const EditModal: React.FC<EditModalProps> = ({
  isOpen,
  onClose,
  onSave,
  initialData,
  existingFolders = [],
  defaultCategory = '',
}) => {
  const [formData, setFormData] = useState<Partial<ManagementTool>>({
    name: '',
    url: '',
    image: '',
    color: '#00f2ff',
    category: '',
  });
  const [isCreatingNewFolder, setIsCreatingNewFolder] = useState(false);
  const [newFolderInput, setNewFolderInput] = useState('');
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setIsCreatingNewFolder(false);
    setNewFolderInput('');
    if (initialData) {
      setFormData({
        ...initialData,
        category: normalizeCategoryName(initialData.category),
      });
    } else {
      setFormData({
        name: '',
        url: '',
        image: '',
        color: '#00f2ff',
        category: normalizeCategoryName(defaultCategory),
      });
    }
  }, [initialData, isOpen, defaultCategory]);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setFormData({ ...formData, image: reader.result as string });
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedCategory = isCreatingNewFolder
      ? normalizeCategoryName(newFolderInput)
      : normalizeCategoryName(formData.category);
    onSave({
      ...formData,
      category: resolvedCategory || undefined,
    });
  };

  const selectedFolderValue = isCreatingNewFolder
    ? NEW_FOLDER_OPTION
    : formData.category || '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div 
        className="absolute inset-0 bg-black/70 backdrop-blur-xl"
        onClick={onClose}
      ></div>
      
      <div className="relative glass-effect bg-[#0d1420]/95 w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-[2.5rem] sm:rounded-[3rem] p-7 sm:p-10 shadow-2xl border border-white/15 fade-in">
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-teal-400 via-cyan-400 to-purple-500"></div>
        
        <div className="flex justify-between items-center mb-7">
          <h2 className="text-2xl sm:text-3xl font-black text-white uppercase tracking-tighter italic">
            {initialData ? 'Editar Link' : 'Nova Ferramenta'}
          </h2>
          <button type="button" onClick={onClose} className="w-10 h-10 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-slate-400 hover:text-white transition-all">
            <i className="fa-solid fa-xmark text-xl"></i>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="space-y-2">
            <label className="text-sm font-black text-slate-200 uppercase ml-1 tracking-widest">Nome do App</label>
            <input
              type="text"
              required
              className="w-full bg-white/5 border border-white/15 rounded-2xl px-6 py-4 text-white placeholder-slate-500 font-bold focus:outline-none focus:border-teal-400 focus:bg-white/10 transition-all"
              placeholder="Ex: Workspace, Financeiro..."
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-black text-slate-200 uppercase ml-1 tracking-widest">Link (URL)</label>
            <input
              type="url"
              required
              className="w-full bg-white/5 border border-white/15 rounded-2xl px-6 py-4 text-white placeholder-slate-500 font-bold focus:outline-none focus:border-teal-400 focus:bg-white/10 transition-all"
              placeholder="https://sua-ferramenta.com"
              value={formData.url}
              onChange={(e) => setFormData({ ...formData, url: e.target.value })}
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="tool-folder-select"
              className="text-sm font-black text-slate-200 uppercase ml-1 tracking-widest"
            >
              Pasta / Categoria <span className="text-slate-400 font-semibold normal-case tracking-normal">(opcional)</span>
            </label>
            <select
              id="tool-folder-select"
              value={selectedFolderValue}
              onChange={(e) => {
                const value = e.target.value;
                if (value === NEW_FOLDER_OPTION) {
                  setIsCreatingNewFolder(true);
                  setNewFolderInput('');
                } else {
                  setIsCreatingNewFolder(false);
                  setFormData({ ...formData, category: value });
                }
              }}
              className="w-full bg-[#111927] border border-white/15 rounded-2xl px-5 py-3.5 text-white font-bold focus:outline-none focus:border-teal-400 transition-all"
            >
              <option value="">Sem categoria</option>
              {existingFolders.map((folder) => (
                <option key={folder.toLowerCase()} value={folder}>
                  {folder}
                </option>
              ))}
              <option value={NEW_FOLDER_OPTION}>+ Criar nova pasta...</option>
            </select>
            {isCreatingNewFolder && (
              <input
                type="text"
                maxLength={60}
                autoFocus
                placeholder="Nome da nova pasta..."
                value={newFolderInput}
                onChange={(e) => setNewFolderInput(e.target.value)}
                className="w-full bg-white/5 border border-teal-400/60 rounded-2xl px-5 py-3 text-white placeholder-slate-500 font-bold focus:outline-none focus:border-teal-300 focus:bg-white/10 transition-all"
              />
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="space-y-2">
              <label className="text-sm font-black text-slate-200 uppercase ml-1 tracking-widest">Logo / Foto</label>
              <div 
                onClick={() => fileInputRef.current?.click()}
                className="w-full h-32 bg-white/5 border-2 border-dashed border-white/20 rounded-2xl flex flex-col items-center justify-center cursor-pointer hover:border-teal-400 hover:bg-teal-500/10 transition-all overflow-hidden"
              >
                {formData.image ? (
                  <img src={formData.image} alt="Preview" className="w-full h-full object-cover" />
                ) : (
                  <>
                    <i className="fa-solid fa-cloud-arrow-up text-2xl text-slate-400 mb-2"></i>
                    <span className="text-xs font-bold text-slate-400 uppercase">Upload Foto</span>
                  </>
                )}
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  className="hidden" 
                  accept="image/*" 
                  onChange={handleFileChange} 
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-black text-slate-200 uppercase ml-1 tracking-widest">Cor Principal</label>
              <div className="flex flex-col space-y-3">
                <div className="flex space-x-3">
                  <input
                    type="color"
                    className="w-16 h-16 rounded-2xl bg-[#111927] border border-white/20 cursor-pointer p-1 overflow-hidden shadow-sm"
                    value={formData.color}
                    onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                  />
                  <input
                    type="text"
                    className="flex-1 bg-white/5 border border-white/15 rounded-2xl px-4 py-4 text-white font-mono font-bold focus:outline-none focus:border-teal-400 focus:bg-white/10 transition-all uppercase"
                    value={formData.color}
                    onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="pt-6 flex space-x-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-5 rounded-2xl bg-white/5 text-slate-200 font-black uppercase tracking-widest hover:bg-white/10 transition-all border border-white/15"
            >
              Voltar
            </button>
            <button
              type="submit"
              className="flex-1 py-5 rounded-2xl bg-gradient-to-r from-teal-500 to-emerald-500 text-slate-950 font-black uppercase tracking-widest hover:from-teal-400 hover:to-emerald-400 active:scale-95 transition-all shadow-[0_0_26px_-6px_rgba(45,212,191,0.5)]"
            >
              {initialData ? 'Salvar Alterações' : 'Criar Ferramenta'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default EditModal;
