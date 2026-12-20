import React from 'react';

interface CategoryCardProps {
  name: string;
  count: number;
  isUncategorized?: boolean;
  isSpecialAll?: boolean;
  isEditMode: boolean;
  isDropTarget?: boolean;
  isDragging?: boolean;
  canMovePrev?: boolean;
  canMoveNext?: boolean;
  onOpen: () => void;
  onMovePrev?: () => void;
  onMoveNext?: () => void;
  onRename?: () => void;
  onDelete?: () => void;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onDragOver?: (e: React.DragEvent) => void;
  onDragLeave?: (e: React.DragEvent) => void;
  onDrop?: (e: React.DragEvent) => void;
  onDragEnd?: () => void;
}

const CategoryCard: React.FC<CategoryCardProps> = ({
  name,
  count,
  isUncategorized = false,
  isSpecialAll = false,
  isEditMode,
  isDropTarget = false,
  isDragging = false,
  canMovePrev = false,
  canMoveNext = false,
  onOpen,
  onMovePrev,
  onMoveNext,
  onRename,
  onDelete,
  draggable = false,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
}) => {
  const iconClass = isSpecialAll
    ? 'fa-solid fa-layer-group'
    : isUncategorized
      ? 'fa-solid fa-inbox'
      : isDropTarget
        ? 'fa-solid fa-folder-open'
        : 'fa-solid fa-folder';

  const countLabel = count === 1 ? '1 link' : `${count} links`;

  const handleCardClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('.cat-action-btn')) return;
    onOpen();
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleCardClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen();
        }
      }}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={`group relative rounded-2xl p-6 sm:p-8 flex flex-col items-center justify-center text-center min-h-[176px] sm:min-h-[196px] select-none transition-all duration-150 cursor-pointer backdrop-blur-xl ${
        isDropTarget
          ? 'bg-teal-500/15 border border-teal-400/80 shadow-[0_0_32px_-4px_rgba(45,212,191,0.45)] ring-1 ring-teal-300/60 -translate-y-0.5'
          : isDragging
            ? 'bg-slate-900/50 border border-white/20 opacity-50 scale-[0.98]'
            : isEditMode
              ? 'bg-[rgba(15,22,34,0.78)] border border-dashed border-teal-400/45 shadow-[0_18px_38px_-14px_rgba(0,0,0,0.8)] hover:border-teal-300/70'
              : 'brutalist-card brutalist-card-hover'
      }`}
    >
      {/* Controles de administração e reordenação (visíveis no modo de edição) */}
      {isEditMode && !isSpecialAll && (
        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 z-10">
          <div className="flex items-center gap-1">
            {!isUncategorized && (
              <>
                <span
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 border border-white/15 text-[10px] font-black uppercase tracking-wider text-slate-300"
                  title="Arraste para reordenar"
                >
                  <i className="fa-solid fa-grip-vertical text-[10px]" aria-hidden="true"></i>
                  <span className="hidden sm:inline">Arrastar</span>
                </span>
                {onMovePrev && (
                  <button
                    type="button"
                    disabled={!canMovePrev}
                    onClick={(e) => {
                      e.stopPropagation();
                      onMovePrev();
                    }}
                    className="cat-action-btn w-7 h-7 rounded-lg bg-white/5 hover:bg-teal-500/25 border border-white/15 text-slate-200 hover:text-teal-200 flex items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    title="Mover pasta para antes"
                    aria-label={`Mover pasta ${name} para antes`}
                  >
                    <i className="fa-solid fa-arrow-left text-[10px]" aria-hidden="true"></i>
                  </button>
                )}
                {onMoveNext && (
                  <button
                    type="button"
                    disabled={!canMoveNext}
                    onClick={(e) => {
                      e.stopPropagation();
                      onMoveNext();
                    }}
                    className="cat-action-btn w-7 h-7 rounded-lg bg-white/5 hover:bg-teal-500/25 border border-white/15 text-slate-200 hover:text-teal-200 flex items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    title="Mover pasta para depois"
                    aria-label={`Mover pasta ${name} para depois`}
                  >
                    <i className="fa-solid fa-arrow-right text-[10px]" aria-hidden="true"></i>
                  </button>
                )}
              </>
            )}
          </div>

          {!isUncategorized && (
            <div className="flex items-center gap-1">
              {onRename && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRename();
                  }}
                  className="cat-action-btn w-7 h-7 rounded-lg bg-white/5 hover:bg-teal-500/25 border border-white/15 text-slate-200 hover:text-teal-200 flex items-center justify-center transition-colors"
                  title="Renomear pasta"
                  aria-label={`Renomear pasta ${name}`}
                >
                  <i className="fa-solid fa-pen text-[10px]" aria-hidden="true"></i>
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete();
                  }}
                  className="cat-action-btn w-7 h-7 rounded-lg bg-white/5 hover:bg-red-500/30 border border-white/15 text-slate-200 hover:text-red-200 flex items-center justify-center transition-colors"
                  title="Excluir pasta"
                  aria-label={`Excluir pasta ${name}`}
                >
                  <i className="fa-solid fa-trash text-[10px]" aria-hidden="true"></i>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Conteúdo principal centralizado */}
      <div
        className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border flex items-center justify-center mb-3.5 ${
          isSpecialAll
            ? 'bg-gradient-to-br from-purple-500/25 to-teal-500/20 border-purple-400/40 text-purple-200 shadow-[0_0_24px_-6px_rgba(168,85,247,0.45)]'
            : isUncategorized
              ? 'bg-white/5 border-white/15 text-slate-300'
              : 'bg-gradient-to-br from-teal-500/20 to-emerald-500/15 border-teal-400/35 text-teal-300 shadow-[0_0_24px_-6px_rgba(45,212,191,0.38)]'
        }`}
      >
        <i className={`${iconClass} text-2xl sm:text-[26px]`} aria-hidden="true"></i>
      </div>

      <h2 className="text-lg sm:text-xl font-black text-white uppercase tracking-tight leading-snug break-words w-full px-2">
        {name}
      </h2>

      <span className="mt-2.5 inline-flex items-center px-3 py-1 rounded-lg bg-white/5 border border-white/10 text-xs font-bold text-slate-300 uppercase tracking-wider">
        {countLabel}
      </span>

      {isDropTarget && (
        <span className="mt-2 text-[11px] font-black uppercase tracking-wider text-teal-300">
          Soltar aqui
        </span>
      )}
    </div>
  );
};

export default CategoryCard;
