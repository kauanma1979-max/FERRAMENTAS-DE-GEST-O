import React, { useEffect, useState } from 'react';
import { validateFolderName } from '../services/folderUtils';
import { useTheme } from '../services/themeContext';

interface FolderModalProps {
  isOpen: boolean;
  mode: 'create' | 'rename';
  initialName?: string;
  existingFolders: string[];
  onClose: () => void;
  onConfirm: (folderName: string) => void;
}

const FolderModal: React.FC<FolderModalProps> = ({
  isOpen,
  mode,
  initialName = '',
  existingFolders,
  onClose,
  onConfirm,
}) => {
  const { isDark } = useTheme();
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setName(initialName);
      setError(null);
    }
  }, [isOpen, initialName]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateFolderName(
      name,
      existingFolders,
      mode === 'rename' ? initialName : undefined
    );
    if (!validation.valid) {
      setError(validation.error || 'Nome inválido.');
      return;
    }
    onConfirm(validation.normalized);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div
        className={`absolute inset-0 backdrop-blur-md ${isDark ? 'bg-black/70' : 'bg-black/45'}`}
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="folder-modal-title"
        className={`relative glass-effect w-full max-w-md rounded-3xl p-7 sm:p-8 shadow-2xl fade-in overflow-hidden ${
          isDark ? 'bg-[#0d1420]/95 border border-white/15' : 'bg-white border-[3px] border-black'
        }`}
      >
        <div
          className={`absolute top-0 left-0 w-full h-1 ${
            isDark
              ? 'bg-gradient-to-r from-teal-400 via-cyan-400 to-purple-500'
              : 'bg-[#F8C34D]'
          }`}
        />

        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                isDark
                  ? 'bg-teal-500/15 border border-teal-400/35 text-teal-300'
                  : 'bg-[#F8C34D] border-2 border-black text-black'
              }`}
            >
              <i
                className={`fa-solid ${
                  mode === 'create' ? 'fa-folder-plus' : 'fa-pen-to-square'
                } text-base`}
                aria-hidden="true"
              />
            </div>
            <h2
              id="folder-modal-title"
              className={`text-xl font-black uppercase tracking-tight ${
                isDark ? 'text-white' : 'text-black'
              }`}
            >
              {mode === 'create' ? 'Nova Pasta' : 'Renomear Pasta'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
              isDark
                ? 'bg-white/5 border border-white/10 text-slate-400 hover:text-white'
                : 'bg-gray-100 border-2 border-black text-black hover:bg-gray-200'
            }`}
          >
            <i className="fa-solid fa-xmark text-base" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <label
              htmlFor="folder-name-input"
              className={`text-xs font-black uppercase tracking-widest block ${
                isDark ? 'text-slate-200' : 'text-black'
              }`}
            >
              Nome da Pasta
            </label>
            <input
              id="folder-name-input"
              type="text"
              autoFocus
              maxLength={60}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Ex: Administração, Financeiro, Projetos..."
              className={`w-full rounded-2xl px-4 py-3.5 font-bold focus:outline-none transition-all ${
                isDark
                  ? 'bg-white/5 border border-white/15 text-white placeholder-slate-500 focus:border-teal-400 focus:bg-white/10'
                  : 'bg-gray-50 border-2 border-black text-black placeholder-black/40 focus:bg-white'
              }`}
            />
            {error && (
              <p
                className={`text-xs font-semibold ${isDark ? 'text-red-300' : 'text-red-600'}`}
                role="alert"
              >
                {error}
              </p>
            )}
            {mode === 'create' && (
              <p className={`text-[11px] leading-relaxed ${isDark ? 'text-slate-400' : 'text-black/60'}`}>
                A pasta será salva permanentemente assim que receber o primeiro cartão.
              </p>
            )}
          </div>

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className={`flex-1 py-3.5 rounded-2xl font-bold text-xs uppercase tracking-wider transition-colors ${
                isDark
                  ? 'bg-white/5 border border-white/15 text-slate-200 hover:bg-white/10'
                  : 'bg-gray-100 border-2 border-black text-black hover:bg-gray-200'
              }`}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className={`flex-1 py-3.5 rounded-2xl font-black text-xs uppercase tracking-wider transition-all ${
                isDark
                  ? 'bg-gradient-to-r from-teal-500 to-emerald-500 text-slate-950 hover:from-teal-400 hover:to-emerald-400 shadow-md'
                  : 'bg-[#F8C34D] border-2 border-black text-black hover:bg-[#f5b62c] shadow-[3px_3px_0px_#111111]'
              }`}
            >
              {mode === 'create' ? 'Criar pasta' : 'Salvar nome'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default FolderModal;
