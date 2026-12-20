import React, { useEffect, useState } from 'react';
import { validateFolderName } from '../services/folderUtils';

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
        className="absolute inset-0 bg-black/70 backdrop-blur-md"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="folder-modal-title"
        className="relative glass-effect bg-[#0d1420]/95 w-full max-w-md rounded-3xl p-7 sm:p-8 shadow-2xl border border-white/15 fade-in overflow-hidden"
      >
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-teal-400 via-cyan-400 to-purple-500" />

        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-500/15 border border-teal-400/35 flex items-center justify-center text-teal-300">
              <i
                className={`fa-solid ${
                  mode === 'create' ? 'fa-folder-plus' : 'fa-pen-to-square'
                } text-base`}
                aria-hidden="true"
              />
            </div>
            <h2
              id="folder-modal-title"
              className="text-xl font-black text-white uppercase tracking-tight"
            >
              {mode === 'create' ? 'Nova Pasta' : 'Renomear Pasta'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="w-9 h-9 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-slate-400 hover:text-white transition-colors"
          >
            <i className="fa-solid fa-xmark text-base" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <label
              htmlFor="folder-name-input"
              className="text-xs font-black text-slate-200 uppercase tracking-widest block"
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
              className="w-full bg-white/5 border border-white/15 rounded-2xl px-4 py-3.5 text-white placeholder-slate-500 font-bold focus:outline-none focus:border-teal-400 focus:bg-white/10 transition-all"
            />
            {error && (
              <p className="text-xs font-semibold text-red-300" role="alert">
                {error}
              </p>
            )}
            {mode === 'create' && (
              <p className="text-[11px] text-slate-400 leading-relaxed">
                A pasta será salva permanentemente assim que receber o primeiro cartão.
              </p>
            )}
          </div>

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3.5 rounded-2xl bg-white/5 border border-white/15 text-slate-200 font-bold text-xs uppercase tracking-wider hover:bg-white/10 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex-1 py-3.5 rounded-2xl bg-gradient-to-r from-teal-500 to-emerald-500 text-slate-950 font-black text-xs uppercase tracking-wider hover:from-teal-400 hover:to-emerald-400 transition-all shadow-md"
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
