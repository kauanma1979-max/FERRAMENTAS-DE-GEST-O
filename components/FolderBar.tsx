import React, { useEffect, useRef, useState } from 'react';
import {
  ALL_TOOLS_VIEW,
  FolderSummary,
  UNCATEGORIZED_VIEW,
} from '../services/folderUtils';

interface FolderBarProps {
  folders: FolderSummary[];
  totalCount: number;
  uncategorizedCount: number;
  activeView: string;
  draggedToolId: string | null;
  dragOverTarget: string | null;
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
  onSelectView,
  onNewFolder,
  onRenameFolder,
  onDeleteFolder,
  onDragOverFolder,
  onDropOnFolder,
}) => {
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
    if (isHovered) {
      return 'bg-cyan-50 text-black border-cyan-500 ring-2 ring-cyan-400/60 scale-[1.02] shadow-md';
    }
    if (isDragging) {
      return isActive
        ? 'bg-black text-white border-cyan-400 border-dashed ring-1 ring-cyan-400/40'
        : 'bg-white/90 text-black border-dashed border-cyan-500/50 hover:border-cyan-500';
    }
    if (isActive) {
      return 'bg-black text-white border-black shadow-sm';
    }
    return 'bg-white/75 text-black/80 border-black/10 hover:bg-black/5 hover:border-black/20';
  };

  return (
    <nav
      ref={barRef}
      aria-label="Organização por pastas"
      className="mb-6 glass-effect rounded-2xl p-3 sm:p-4 border border-black/10 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <i className="fa-solid fa-folder-tree text-black/50 text-xs" aria-hidden="true" />
          <span className="text-[11px] font-bold uppercase tracking-wider text-black/60">
            Pastas
          </span>
          {isDragging && (
            <span className="text-[11px] font-semibold text-cyan-800 bg-cyan-50 border border-cyan-200 px-2 py-0.5 rounded-md">
              Solte em uma pasta para mover
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onNewFolder}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/5 hover:bg-black hover:text-white text-black text-xs font-bold uppercase tracking-wider border border-black/10 transition-colors"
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
              ? 'bg-black text-white border-black shadow-sm'
              : 'bg-white/75 text-black/80 border-black/10 hover:bg-black/5 hover:border-black/20'
          }`}
        >
          <i className="fa-solid fa-layer-group text-[11px]" aria-hidden="true" />
          <span>Todas as ferramentas</span>
          <span
            className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold ${
              activeView === ALL_TOOLS_VIEW
                ? 'bg-white/20 text-white'
                : 'bg-black/10 text-black/70'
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
              activeView === UNCATEGORIZED_VIEW && dragOverTarget !== UNCATEGORIZED_VIEW
                ? 'bg-white/20 text-white'
                : 'bg-black/10 text-black/70'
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
                    dragOverTarget === folder.name
                      ? 'text-cyan-700'
                      : isActive
                        ? 'text-cyan-400'
                        : 'text-black/55'
                  }`}
                  aria-hidden="true"
                />
                <span className="max-w-[160px] truncate">{folder.name}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold ${
                    isActive && dragOverTarget !== folder.name
                      ? 'bg-white/20 text-white'
                      : 'bg-black/10 text-black/70'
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
                  isActive && dragOverTarget !== folder.name
                    ? 'text-white/70 hover:text-white hover:bg-white/10'
                    : 'text-black/45 hover:text-black hover:bg-black/5'
                }`}
              >
                <i className="fa-solid fa-ellipsis-vertical text-[11px]" aria-hidden="true" />
              </button>

              {isMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full mt-1.5 z-30 w-44 bg-white rounded-xl border border-black/10 shadow-xl py-1 overflow-hidden"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenuFolder(null);
                      onRenameFolder(folder.name);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-bold text-black hover:bg-black/5 flex items-center gap-2 transition-colors"
                  >
                    <i className="fa-solid fa-pen text-[11px] text-black/55" aria-hidden="true" />
                    <span>Renomear pasta</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenuFolder(null);
                      onDeleteFolder(folder.name);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-bold text-red-600 hover:bg-red-50 flex items-center gap-2 transition-colors"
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
