import React, { useEffect, useRef, useState } from 'react';
import {
  ALL_TOOLS_VIEW,
  FolderSummary,
  UNCATEGORIZED_VIEW,
} from '../services/folderUtils';
import { useTheme } from '../services/themeContext';

interface FolderBarProps {
  folders: FolderSummary[];
  totalCount: number;
  uncategorizedCount: number;
  activeView: string;
  draggedToolId: string | null;
  dragOverTarget: string | null;
  isSticky?: boolean;
  onSelectView: (view: string) => void;
  onNewFolder: () => void;
  onRenameFolder: (folderName: string) => void;
  onDeleteFolder: (folderName: string) => void;
  onDragOverFolder: (target: string | null) => void;
  onDropOnFolder: (target: string, e: React.DragEvent) => void;
}

const FolderBar: React.FC<FolderBarProps> = ({
  folders,
  totalCount,
  uncategorizedCount,
  activeView,
  draggedToolId,
  dragOverTarget,
  isSticky = false,
  onSelectView,
  onNewFolder,
  onRenameFolder,
  onDeleteFolder,
  onDragOverFolder,
  onDropOnFolder,
}) => {
  const { isDark } = useTheme();
  const [openMenuFolder, setOpenMenuFolder] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(event.target as Node)) {
        setOpenMenuFolder(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenuFolder(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const isDragging = draggedToolId !== null;

  const handleDragOver = (e: React.DragEvent, target: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverTarget !== target) {
      onDragOverFolder(target);
    }
  };

  const handleDragLeave = (e: React.DragEvent, target: string) => {
    const related = e.relatedTarget as Node | null;
    if (related && e.currentTarget.contains(related)) return;
    if (dragOverTarget === target) {
      onDragOverFolder(null);
    }
  };

  const handleDrop = (e: React.DragEvent, target: string) => {
    e.preventDefault();
    e.stopPropagation();
    onDragOverFolder(null);
    onDropOnFolder(target, e);
  };

  const dropZoneClass = (target: string, isActive: boolean) => {
    const isHovered = isDragging && dragOverTarget === target;
    if (isDark) {
      if (isHovered) {
        return 'bg-teal-500/20 text-white border-teal-400 ring-2 ring-teal-400/50 scale-[1.02] shadow-[0_0_20px_-4px_rgba(45,212,191,0.45)]';
      }
      if (isDragging) {
        return isActive
          ? 'bg-teal-500/15 text-teal-200 border-teal-400 border-dashed ring-1 ring-teal-400/40'
          : 'bg-white/5 text-slate-200 border-dashed border-teal-400/50 hover:border-teal-300';
      }
      if (isActive) {
        return 'bg-gradient-to-r from-teal-500/25 to-emerald-500/20 text-teal-200 border-teal-400/50 shadow-[0_0_16px_-6px_rgba(45,212,191,0.35)]';
      }
      return 'bg-white/5 text-slate-200 border-white/12 hover:bg-white/10 hover:border-white/25';
    }

    if (isHovered) {
      return 'bg-cyan-100 text-black border-cyan-600 ring-2 ring-cyan-400 scale-[1.02]';
    }
    if (isDragging) {
      return isActive
        ? 'bg-[#F8C34D] text-black border-black border-dashed ring-1 ring-black/40'
        : 'bg-white text-black border-dashed border-black/60 hover:border-black';
    }
    if (isActive) {
      return 'bg-[#F8C34D] text-black border-black shadow-[2px_2px_0px_#111111]';
    }
    return 'bg-gray-100 text-black border-black/40 hover:bg-gray-200 hover:border-black';
  };

  return (
    <nav
      ref={barRef}
      aria-label="Destinos e organização por pastas"
      className={`mb-6 brutalist-card-sm rounded-2xl p-3 sm:p-4 ${
        isSticky ? 'sticky top-3 z-30' : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <i
            className={`fa-solid fa-folder-tree text-xs ${
              isDark ? 'text-teal-300' : 'text-black'
            }`}
            aria-hidden="true"
          />
          <span
            className={`text-[11px] font-black uppercase tracking-wider ${
              isDark ? 'text-slate-200' : 'text-black'
            }`}
          >
            {isSticky ? 'Destinos de organização (solte um link aqui)' : 'Pastas'}
          </span>
          {isDragging && (
            <span
              className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                isDark
                  ? 'text-teal-200 bg-teal-500/15 border-teal-400/40'
                  : 'text-cyan-900 bg-cyan-50 border-cyan-500'
              }`}
            >
              Solte em uma pasta para mover
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onNewFolder}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider transition-colors ${
            isDark
              ? 'bg-teal-500/20 hover:bg-teal-400 hover:text-slate-950 text-teal-200 border border-teal-400/40'
              : 'bg-[#F8C34D] hover:bg-[#f5b62c] text-black border-2 border-black'
          }`}
        >
          <i className="fa-solid fa-folder-plus text-[11px]" aria-hidden="true" />
          <span>+ Nova pasta</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {/* Todas as ferramentas */}
        <button
          type="button"
          onClick={() => onSelectView(ALL_TOOLS_VIEW)}
          aria-pressed={activeView === ALL_TOOLS_VIEW}
          className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition-all ${
            activeView === ALL_TOOLS_VIEW
              ? isDark
                ? 'bg-gradient-to-r from-purple-500/25 to-teal-500/20 text-white border-purple-400/45 shadow-sm'
                : 'bg-black text-white border-black shadow-[2px_2px_0px_#111111]'
              : isDark
                ? 'bg-white/5 text-slate-200 border-white/12 hover:bg-white/10 hover:border-white/25'
                : 'bg-gray-100 text-black border-black/40 hover:bg-gray-200 hover:border-black'
          }`}
        >
          <i className="fa-solid fa-layer-group text-[11px]" aria-hidden="true" />
          <span>Todas as ferramentas</span>
          <span
            className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold ${
              activeView === ALL_TOOLS_VIEW
                ? 'bg-white/20 text-white'
                : isDark
                  ? 'bg-white/10 text-slate-300'
                  : 'bg-white text-black border border-black/20'
            }`}
          >
            {totalCount}
          </span>
        </button>

        {/* Sem categoria */}
        <button
          type="button"
          onClick={() => onSelectView(UNCATEGORIZED_VIEW)}
          onDragOver={(e) => handleDragOver(e, UNCATEGORIZED_VIEW)}
          onDragLeave={(e) => handleDragLeave(e, UNCATEGORIZED_VIEW)}
          onDrop={(e) => handleDrop(e, UNCATEGORIZED_VIEW)}
          aria-pressed={activeView === UNCATEGORIZED_VIEW}
          data-folder-drop={UNCATEGORIZED_VIEW}
          className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition-all ${dropZoneClass(
            UNCATEGORIZED_VIEW,
            activeView === UNCATEGORIZED_VIEW
          )}`}
        >
          <i className="fa-solid fa-inbox text-[11px]" aria-hidden="true" />
          <span>Sem categoria</span>
          <span
            className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold ${
              isDark
                ? activeView === UNCATEGORIZED_VIEW && dragOverTarget !== UNCATEGORIZED_VIEW
                  ? 'bg-teal-400/20 text-teal-100'
                  : 'bg-white/10 text-slate-300'
                : 'bg-white/80 text-black border border-black/20'
            }`}
          >
            {uncategorizedCount}
          </span>
        </button>

        {/* Pastas criadas pelo usuário */}
        {folders.map((folder) => {
          const isActive = activeView.toLowerCase() === folder.name.toLowerCase();
          const isMenuOpen = openMenuFolder === folder.name;
          return (
            <div
              key={folder.name.toLowerCase()}
              onDragOver={(e) => handleDragOver(e, folder.name)}
              onDragLeave={(e) => handleDragLeave(e, folder.name)}
              onDrop={(e) => handleDrop(e, folder.name)}
              data-folder-drop={folder.name}
              className={`relative inline-flex items-center rounded-xl border text-xs font-bold transition-all ${dropZoneClass(
                folder.name,
                isActive
              )}`}
            >
              <button
                type="button"
                onClick={() => onSelectView(folder.name)}
                aria-pressed={isActive}
                className="inline-flex items-center gap-2 pl-3 pr-1.5 py-2 rounded-l-xl focus:outline-none"
              >
                <i
                  className={`fa-solid ${
                    isActive || dragOverTarget === folder.name
                      ? 'fa-folder-open'
                      : 'fa-folder'
                  } text-[12px] ${
                    isDark
                      ? dragOverTarget === folder.name || isActive
                        ? 'text-teal-300'
                        : 'text-slate-400'
                      : 'text-black'
                  }`}
                  aria-hidden="true"
                />
                <span className="max-w-[160px] truncate">{folder.name}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold ${
                    isDark
                      ? isActive && dragOverTarget !== folder.name
                        ? 'bg-teal-400/20 text-teal-100'
                        : 'bg-white/10 text-slate-300'
                      : 'bg-white/80 text-black border border-black/20'
                  }`}
                >
                  {folder.count}
                </span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenMenuFolder((prev) => (prev === folder.name ? null : folder.name));
                }}
                aria-label={`Opções da pasta ${folder.name}`}
                aria-haspopup="menu"
                aria-expanded={isMenuOpen}
                className={`px-2 py-2 rounded-r-xl transition-colors ${
                  isDark
                    ? isActive && dragOverTarget !== folder.name
                      ? 'text-teal-200/80 hover:text-white hover:bg-white/10'
                      : 'text-slate-400 hover:text-white hover:bg-white/10'
                    : 'text-black/70 hover:text-black hover:bg-black/10'
                }`}
              >
                <i className="fa-solid fa-ellipsis-vertical text-[11px]" aria-hidden="true" />
              </button>

              {isMenuOpen && (
                <div
                  role="menu"
                  className={`absolute right-0 top-full mt-1.5 z-30 w-44 rounded-xl shadow-2xl py-1 overflow-hidden ${
                    isDark
                      ? 'bg-[#0f1623] border border-white/15 backdrop-blur-xl'
                      : 'bg-white border-2 border-black'
                  }`}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenuFolder(null);
                      onRenameFolder(folder.name);
                    }}
                    className={`w-full px-3.5 py-2 text-left text-xs font-bold flex items-center gap-2 transition-colors ${
                      isDark
                        ? 'text-slate-100 hover:bg-white/10'
                        : 'text-black hover:bg-[#F8C34D]'
                    }`}
                  >
                    <i
                      className={`fa-solid fa-pen text-[11px] ${
                        isDark ? 'text-teal-300' : 'text-black'
                      }`}
                      aria-hidden="true"
                    />
                    <span>Renomear pasta</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenuFolder(null);
                      onDeleteFolder(folder.name);
                    }}
                    className={`w-full px-3.5 py-2 text-left text-xs font-bold flex items-center gap-2 transition-colors ${
                      isDark
                        ? 'text-red-300 hover:bg-red-500/20'
                        : 'text-red-700 hover:bg-red-100'
                    }`}
                  >
                    <i className="fa-solid fa-trash text-[11px]" aria-hidden="true" />
                    <span>Excluir pasta</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </nav>
  );
};

export default FolderBar;
