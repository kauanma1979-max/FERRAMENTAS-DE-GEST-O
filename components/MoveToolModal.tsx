import React, { useEffect, useState } from 'react';
import { ManagementTool } from '../types';
import {
  folderNamesEqual,
  normalizeCategoryName,
  UNCATEGORIZED_VIEW,
  validateFolderName,
} from '../services/folderUtils';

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
        className="absolute inset-0 bg-black/40 backdrop-blur-md"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="move-tool-modal-title"
        className="relative glass-effect bg-white w-full max-w-md rounded-3xl p-6 sm:p-8 shadow-2xl border border-black/10 fade-in overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-cyan-400 via-purple-600 to-black" />

        <div className="flex items-start justify-between gap-3 mb-5">
          <div className="min-w-0">
            <h2
              id="move-tool-modal-title"
              className="text-lg font-black text-black uppercase tracking-tight"
            >
              Mover para Pasta
            </h2>
            <p className="text-xs font-semibold text-black/55 truncate mt-0.5">
              {tool.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="w-9 h-9 rounded-full bg-black/5 flex items-center justify-center text-black/45 hover:text-black transition-colors flex-shrink-0"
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
              !currentCategory
                ? 'bg-black text-white border-black'
                : 'bg-gray-50 text-black border-black/10 hover:bg-black/5'
            }`}
          >
            <span className="inline-flex items-center gap-2.5">
              <i className="fa-solid fa-inbox" aria-hidden="true" />
              <span>Sem categoria</span>
            </span>
            {!currentCategory && (
              <i className="fa-solid fa-check text-cyan-400" aria-hidden="true" />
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
                  isCurrent
                    ? 'bg-black text-white border-black'
                    : 'bg-gray-50 text-black border-black/10 hover:bg-black/5'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <i
                    className={`fa-solid ${isCurrent ? 'fa-folder-open text-cyan-400' : 'fa-folder text-black/50'}`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{folder}</span>
                </span>
                {isCurrent && (
                  <i className="fa-solid fa-check text-cyan-400" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleCreateAndMove} className="mt-5 pt-4 border-t border-black/10 space-y-2.5">
          <label
            htmlFor="move-new-folder-input"
            className="text-[11px] font-bold uppercase tracking-wider text-black/60 block"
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
              className="flex-1 min-w-0 bg-gray-50 border border-black/15 rounded-xl px-3 py-2.5 text-xs font-bold text-black focus:outline-none focus:border-cyan-400 focus:bg-white"
            />
            <button
              type="submit"
              className="px-3.5 py-2.5 rounded-xl bg-black hover:bg-cyan-400 hover:text-black text-white text-xs font-bold uppercase tracking-wider transition-colors flex-shrink-0"
            >
              Mover
            </button>
          </div>
          {error && (
            <p className="text-[11px] font-semibold text-red-600" role="alert">
              {error}
            </p>
          )}
        </form>
      </div>
    </div>
  );
};

export default MoveToolModal;
