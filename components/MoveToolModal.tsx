import React, { useEffect, useState } from 'react';
import { ManagementTool } from '../types';
import {
  folderNamesEqual,
  normalizeCategoryName,
  UNCATEGORIZED_VIEW,
  validateFolderName,
} from '../services/folderUtils';
import { useTheme } from '../services/themeContext';

interface MoveToolModalProps {
  isOpen: boolean;
  tool: ManagementTool | null;
  folders: string[];
  onClose: () => void;
  onMove: (toolId: string, targetFolder: string) => void;
}

const MoveToolModal: React.FC<MoveToolModalProps> = ({
  isOpen,
  tool,
  folders,
  onClose,
  onMove,
}) => {
  const { isDark } = useTheme();
  const [newFolderName, setNewFolderName] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setNewFolderName('');
      setError(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen || !tool) return null;

  const currentCategory = normalizeCategoryName(tool.category);

  const handleCreateAndMove = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateFolderName(newFolderName, folders);
    if (!validation.valid) {
      setError(validation.error || 'Nome inválido.');
      return;
    }
    onMove(tool.id, validation.normalized);
    onClose();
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
        aria-labelledby="move-tool-modal-title"
        className={`relative glass-effect w-full max-w-md rounded-3xl p-6 sm:p-8 shadow-2xl fade-in overflow-hidden max-h-[90vh] flex flex-col ${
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

        <div className="flex items-start justify-between gap-3 mb-5">
          <div className="min-w-0">
            <h2
              id="move-tool-modal-title"
              className={`text-lg font-black uppercase tracking-tight ${
                isDark ? 'text-white' : 'text-black'
              }`}
            >
              Mover para Pasta
            </h2>
            <p className={`text-xs font-semibold truncate mt-0.5 ${isDark ? 'text-slate-400' : 'text-black/60'}`}>
              {tool.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors flex-shrink-0 ${
              isDark
                ? 'bg-white/5 border border-white/10 text-slate-400 hover:text-white'
                : 'bg-gray-100 border-2 border-black text-black hover:bg-gray-200'
            }`}
          >
            <i className="fa-solid fa-xmark text-base" />
          </button>
        </div>

        <div className="space-y-2 overflow-y-auto pr-1 flex-1">
          <button
            type="button"
            onClick={() => {
              onMove(tool.id, UNCATEGORIZED_VIEW);
              onClose();
            }}
            className={`w-full px-4 py-3 rounded-xl border text-left text-xs font-bold flex items-center justify-between transition-colors ${
              isDark
                ? !currentCategory
                  ? 'bg-teal-500/20 text-teal-100 border-teal-400/50'
                  : 'bg-white/5 text-slate-200 border-white/10 hover:bg-white/10'
                : !currentCategory
                  ? 'bg-[#F8C34D] text-black border-2 border-black'
                  : 'bg-gray-50 text-black border-black/20 hover:bg-gray-100'
            }`}
          >
            <span className="inline-flex items-center gap-2.5">
              <i className="fa-solid fa-inbox" aria-hidden="true" />
              <span>Sem categoria</span>
            </span>
            {!currentCategory && (
              <i
                className={`fa-solid fa-check ${isDark ? 'text-teal-300' : 'text-black'}`}
                aria-hidden="true"
              />
            )}
          </button>

          {folders.map((folder) => {
            const isCurrent = folderNamesEqual(currentCategory, folder);
            return (
              <button
                key={folder.toLowerCase()}
                type="button"
                onClick={() => {
                  onMove(tool.id, folder);
                  onClose();
                }}
                className={`w-full px-4 py-3 rounded-xl border text-left text-xs font-bold flex items-center justify-between transition-colors ${
                  isDark
                    ? isCurrent
                      ? 'bg-teal-500/20 text-teal-100 border-teal-400/50'
                      : 'bg-white/5 text-slate-200 border-white/10 hover:bg-white/10'
                    : isCurrent
                      ? 'bg-[#F8C34D] text-black border-2 border-black'
                      : 'bg-gray-50 text-black border-black/20 hover:bg-gray-100'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <i
                    className={`fa-solid ${
                      isCurrent
                        ? isDark
                          ? 'fa-folder-open text-teal-300'
                          : 'fa-folder-open text-black'
                        : isDark
                          ? 'fa-folder text-slate-400'
                          : 'fa-folder text-black/60'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{folder}</span>
                </span>
                {isCurrent && (
                  <i
                    className={`fa-solid fa-check ${isDark ? 'text-teal-300' : 'text-black'}`}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>

        <form
          onSubmit={handleCreateAndMove}
          className={`mt-5 pt-4 border-t space-y-2.5 ${
            isDark ? 'border-white/10' : 'border-black/15'
          }`}
        >
          <label
            htmlFor="move-new-folder-input"
            className={`text-[11px] font-bold uppercase tracking-wider block ${
              isDark ? 'text-slate-400' : 'text-black/60'
            }`}
          >
            Ou criar nova pasta e mover
          </label>
          <div className="flex gap-2">
            <input
              id="move-new-folder-input"
              type="text"
              maxLength={60}
              value={newFolderName}
              onChange={(e) => {
                setNewFolderName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Nome da nova pasta..."
              className={`flex-1 min-w-0 rounded-xl px-3 py-2.5 text-xs font-bold focus:outline-none ${
                isDark
                  ? 'bg-white/5 border border-white/15 text-white placeholder-slate-500 focus:border-teal-400 focus:bg-white/10'
                  : 'bg-gray-50 border-2 border-black text-black placeholder-black/40 focus:bg-white'
              }`}
            />
            <button
              type="submit"
              className={`px-3.5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-colors flex-shrink-0 ${
                isDark
                  ? 'bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-slate-950'
                  : 'bg-[#F8C34D] hover:bg-[#f5b62c] border-2 border-black text-black'
              }`}
            >
              Mover
            </button>
          </div>
          {error && (
            <p
              className={`text-[11px] font-semibold ${isDark ? 'text-red-300' : 'text-red-600'}`}
              role="alert"
            >
              {error}
            </p>
          )}
        </form>
      </div>
    </div>
  );
};

export default MoveToolModal;
