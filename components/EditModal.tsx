
import React, { useState, useEffect, useRef } from 'react';
import { ManagementTool } from '../types';
import { normalizeCategoryName } from '../services/folderUtils';
import { useTheme } from '../services/themeContext';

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
  const { isDark } = useTheme();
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

  const labelClass = isDark
    ? 'text-sm font-black text-slate-200 uppercase ml-1 tracking-widest'
    : 'text-sm font-black text-black uppercase ml-1 tracking-widest';

  const inputClass = isDark
    ? 'w-full bg-white/5 border border-white/15 rounded-2xl px-6 py-4 text-white placeholder-slate-500 font-bold focus:outline-none focus:border-teal-400 focus:bg-white/10 transition-all'
    : 'w-full bg-gray-50 border-2 border-black rounded-2xl px-6 py-4 text-black placeholder-black/40 font-bold focus:outline-none focus:bg-white transition-all';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className={`absolute inset-0 backdrop-blur-xl ${isDark ? 'bg-black/70' : 'bg-black/45'}`}
        onClick={onClose}
      ></div>

      <div
        className={`relative glass-effect w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-[2.5rem] sm:rounded-[3rem] p-7 sm:p-10 shadow-2xl fade-in ${
          isDark ? 'bg-[#0d1420]/95 border border-white/15' : 'bg-white border-[3px] border-black'
        }`}
      >
        <div
          className={`absolute top-0 left-0 w-full h-1 ${
            isDark
              ? 'bg-gradient-to-r from-teal-400 via-cyan-400 to-purple-500'
              : 'bg-[#F8C34D]'
          }`}
        ></div>

        <div className="flex justify-between items-center mb-7">
          <h2
            className={`text-2xl sm:text-3xl font-black uppercase tracking-tighter italic ${
              isDark ? 'text-white' : 'text-black'
            }`}
          >
            {initialData ? 'Editar Link' : 'Nova Ferramenta'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
              isDark
                ? 'bg-white/5 border border-white/10 text-slate-400 hover:text-white'
                : 'bg-gray-100 border-2 border-black text-black hover:bg-gray-200'
            }`}
          >
            <i className="fa-solid fa-xmark text-xl"></i>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="space-y-2">
            <label className={labelClass}>Nome do App</label>
            <input
              type="text"
              required
              className={inputClass}
              placeholder="Ex: Workspace, Financeiro..."
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            />
          </div>

          <div className="space-y-2">
            <label className={labelClass}>Link (URL)</label>
            <input
              type="url"
              required
              className={inputClass}
              placeholder="https://sua-ferramenta.com"
              value={formData.url}
              onChange={(e) => setFormData({ ...formData, url: e.target.value })}
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="tool-folder-select" className={labelClass}>
              Pasta / Categoria{' '}
              <span
                className={`font-semibold normal-case tracking-normal ${
                  isDark ? 'text-slate-400' : 'text-black/55'
                }`}
              >
                (opcional)
              </span>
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
              className={`w-full rounded-2xl px-5 py-3.5 font-bold focus:outline-none transition-all ${
                isDark
                  ? 'bg-[#111927] border border-white/15 text-white focus:border-teal-400'
                  : 'bg-gray-50 border-2 border-black text-black focus:bg-white'
              }`}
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
                className={`w-full rounded-2xl px-5 py-3 font-bold focus:outline-none transition-all ${
                  isDark
                    ? 'bg-white/5 border border-teal-400/60 text-white placeholder-slate-500 focus:border-teal-300 focus:bg-white/10'
                    : 'bg-gray-50 border-2 border-black text-black placeholder-black/40 focus:bg-white'
                }`}
              />
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="space-y-2">
              <label className={labelClass}>Logo / Foto</label>
              <div
                onClick={() => fileInputRef.current?.click()}
                className={`w-full h-32 border-2 border-dashed rounded-2xl flex flex-col items-center justify-center cursor-pointer transition-all overflow-hidden ${
                  isDark
                    ? 'bg-white/5 border-white/20 hover:border-teal-400 hover:bg-teal-500/10'
                    : 'bg-gray-50 border-black/40 hover:border-black hover:bg-[#F8C34D]/20'
                }`}
              >
                {formData.image ? (
                  <img src={formData.image} alt="Preview" className="w-full h-full object-cover" />
                ) : (
                  <>
                    <i
                      className={`fa-solid fa-cloud-arrow-up text-2xl mb-2 ${
                        isDark ? 'text-slate-400' : 'text-black/50'
                      }`}
                    ></i>
                    <span
                      className={`text-xs font-bold uppercase ${
                        isDark ? 'text-slate-400' : 'text-black/60'
                      }`}
                    >
                      Upload Foto
                    </span>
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
              <label className={labelClass}>Cor Principal</label>
              <div className="flex flex-col space-y-3">
                <div className="flex space-x-3">
                  <input
                    type="color"
                    className={`w-16 h-16 rounded-2xl cursor-pointer p-1 overflow-hidden shadow-sm ${
                      isDark
                        ? 'bg-[#111927] border border-white/20'
                        : 'bg-white border-2 border-black'
                    }`}
                    value={formData.color}
                    onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                  />
                  <input
                    type="text"
                    className={`flex-1 rounded-2xl px-4 py-4 font-mono font-bold focus:outline-none transition-all uppercase ${
                      isDark
                        ? 'bg-white/5 border border-white/15 text-white focus:border-teal-400 focus:bg-white/10'
                        : 'bg-gray-50 border-2 border-black text-black focus:bg-white'
                    }`}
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
              className={`flex-1 py-5 rounded-2xl font-black uppercase tracking-widest transition-all ${
                isDark
                  ? 'bg-white/5 text-slate-200 hover:bg-white/10 border border-white/15'
                  : 'bg-gray-100 text-black hover:bg-gray-200 border-2 border-black'
              }`}
            >
              Voltar
            </button>
            <button
              type="submit"
              className={`flex-1 py-5 rounded-2xl font-black uppercase tracking-widest active:scale-95 transition-all ${
                isDark
                  ? 'bg-gradient-to-r from-teal-500 to-emerald-500 text-slate-950 hover:from-teal-400 hover:to-emerald-400 shadow-[0_0_26px_-6px_rgba(45,212,191,0.5)]'
                  : 'bg-[#F8C34D] text-black hover:bg-[#f5b62c] border-2 border-black shadow-[4px_4px_0px_#111111]'
              }`}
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
