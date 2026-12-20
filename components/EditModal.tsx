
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
        className="absolute inset-0 bg-white/40 backdrop-blur-xl"
        onClick={onClose}
      ></div>
      
      <div className="relative glass-effect bg-white w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-[2.5rem] sm:rounded-[3rem] p-7 sm:p-10 shadow-[0_50px_100px_rgba(0,0,0,0.2)] border border-black/5 fade-in">
        <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-cyan-400 via-purple-600 to-black"></div>
        
        <div className="flex justify-between items-center mb-7">
          <h2 className="text-2xl sm:text-3xl font-black text-black uppercase tracking-tighter italic">
            {initialData ? 'Editar Link' : 'Nova Ferramenta'}
          </h2>
          <button type="button" onClick={onClose} className="w-10 h-10 rounded-full bg-black/5 flex items-center justify-center text-black/40 hover:text-black transition-all">
            <i className="fa-solid fa-xmark text-xl"></i>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="space-y-2">
            <label className="text-sm font-black text-black uppercase ml-1 tracking-widest">Nome do App</label>
            <input
              type="text"
              required
              className="w-full bg-gray-50 border-2 border-transparent rounded-2xl px-6 py-4 text-black font-bold focus:outline-none focus:border-cyan-400 focus:bg-white transition-all shadow-inner"
              placeholder="Ex: Workspace, Financeiro..."
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-black text-black uppercase ml-1 tracking-widest">Link (URL)</label>
            <input
              type="url"
              required
              className="w-full bg-gray-50 border-2 border-transparent rounded-2xl px-6 py-4 text-black font-bold focus:outline-none focus:border-cyan-400 focus:bg-white transition-all shadow-inner"
              placeholder="https://sua-ferramenta.com"
              value={formData.url}
              onChange={(e) => setFormData({ ...formData, url: e.target.value })}
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="tool-folder-select"
              className="text-sm font-black text-black uppercase ml-1 tracking-widest"
            >
              Pasta / Categoria <span className="text-black/35 font-semibold normal-case tracking-normal">(opcional)</span>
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
              className="w-full bg-gray-50 border-2 border-transparent rounded-2xl px-5 py-3.5 text-black font-bold focus:outline-none focus:border-cyan-400 focus:bg-white transition-all shadow-inner"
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
                className="w-full bg-gray-50 border-2 border-cyan-300 rounded-2xl px-5 py-3 text-black font-bold focus:outline-none focus:border-cyan-500 focus:bg-white transition-all"
              />
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="space-y-2">
              <label className="text-sm font-black text-black uppercase ml-1 tracking-widest">Logo / Foto</label>
              <div 
                onClick={() => fileInputRef.current?.click()}
                className="w-full h-32 bg-gray-50 border-2 border-dashed border-black/10 rounded-2xl flex flex-col items-center justify-center cursor-pointer hover:border-cyan-400 hover:bg-cyan-50 transition-all overflow-hidden"
              >
                {formData.image ? (
                  <img src={formData.image} alt="Preview" className="w-full h-full object-cover" />
                ) : (
                  <>
                    <i className="fa-solid fa-cloud-arrow-up text-2xl text-black/20 mb-2"></i>
                    <span className="text-xs font-bold text-black/30 uppercase">Upload Foto</span>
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
              <label className="text-sm font-black text-black uppercase ml-1 tracking-widest">Cor Principal</label>
              <div className="flex flex-col space-y-3">
                <div className="flex space-x-3">
                  <input
                    type="color"
                    className="w-16 h-16 rounded-2xl bg-white border-2 border-black/5 cursor-pointer p-1 overflow-hidden shadow-sm"
                    value={formData.color}
                    onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                  />
                  <input
                    type="text"
                    className="flex-1 bg-gray-50 border-2 border-transparent rounded-2xl px-4 py-4 text-black font-mono font-bold focus:outline-none focus:border-cyan-400 focus:bg-white transition-all uppercase shadow-inner"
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
              className="flex-1 py-5 rounded-2xl bg-black/5 text-black font-black uppercase tracking-widest hover:bg-black hover:text-white transition-all border-2 border-transparent"
            >
              Voltar
            </button>
            <button
              type="submit"
              className="flex-1 py-5 rounded-2xl bg-black text-white font-black uppercase tracking-widest hover:bg-cyan-400 hover:text-black active:scale-95 transition-all shadow-[0_20px_40px_rgba(0,0,0,0.2)]"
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
