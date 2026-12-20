
import React from 'react';
import { ManagementTool } from '../types';
import { useTheme } from '../services/themeContext';

interface ToolCardProps {
  tool: ManagementTool;
  onEdit: () => void;
  onDelete: () => void;
  onMove: () => void;
  isDropTarget?: boolean;
  isEditMode?: boolean;
  isDragging?: boolean;
}

const ToolCard: React.FC<ToolCardProps> = ({
  tool,
  onEdit,
  onDelete,
  onMove,
  isDropTarget = false,
  isEditMode = false,
  isDragging = false,
}) => {
  const { isDark } = useTheme();

  const handleClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('.action-btn')) return;
    if (isEditMode) return;
    window.open(tool.url, '_blank');
  };

  const cardSurface = isDark
    ? `bg-[rgba(15,22,34,0.78)] backdrop-blur-xl border ${
        isDropTarget
          ? 'border-teal-400/80 ring-2 ring-teal-400/50 shadow-[0_0_26px_-6px_rgba(45,212,191,0.45)]'
          : isDragging
            ? 'border-white/25 shadow-[0_12px_24px_-10px_rgba(0,0,0,0.8)]'
            : 'border-white/12 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_16px_32px_-12px_rgba(0,0,0,0.75)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_24px_-8px_rgba(45,212,191,0.3)]'
      }`
    : `bg-white border-2 ${
        isDropTarget
          ? 'border-cyan-600 ring-2 ring-cyan-400 shadow-[4px_4px_0px_#0891b2]'
          : isDragging
            ? 'border-black shadow-[2px_2px_0px_#111111]'
            : 'border-black shadow-[4px_4px_0px_#111111] hover:shadow-[6px_6px_0px_#111111]'
      }`;

  const actionBtnClass = isDark
    ? 'bg-white/10 hover:bg-teal-500/30 border border-white/15 text-slate-200 hover:text-teal-200'
    : 'bg-gray-100 hover:bg-[#F8C34D] border border-black/40 text-black';

  return (
    <div
      onClick={handleClick}
      className={`group relative fade-in rounded-2xl p-3 sm:p-4 aspect-square w-full flex flex-col items-center justify-between transition-shadow duration-150 overflow-hidden ${cardSurface} ${
        isEditMode ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
      }`}
    >
      {isEditMode && (
        <div
          className={`absolute top-2 left-2 w-6 h-6 rounded-lg flex items-center justify-center z-10 pointer-events-none ${
            isDark
              ? 'bg-teal-500/20 border border-teal-400/40 text-teal-200'
              : 'bg-[#F8C34D] border border-black text-black'
          }`}
          aria-hidden="true"
        >
          <i className="fa-solid fa-grip-vertical text-[10px]"></i>
        </div>
      )}

      {/* Action Buttons */}
      <div
        className={`absolute top-2 right-2 flex space-x-1 transition-opacity duration-200 z-10 ${
          isEditMode
            ? 'opacity-100'
            : 'opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100'
        }`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onMove();
          }}
          className={`action-btn w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${actionBtnClass}`}
          title="Mover para pasta"
          aria-label={`Mover ${tool.name} para pasta`}
        >
          <i className="fa-solid fa-folder-open text-[11px]"></i>
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEdit();
          }}
          className={`action-btn w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${actionBtnClass}`}
          title="Editar"
          aria-label={`Editar ${tool.name}`}
        >
          <i className="fa-solid fa-pen-to-square text-xs"></i>
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className={`action-btn w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
            isDark
              ? 'bg-white/10 hover:bg-red-500/35 border border-white/15 text-slate-200 hover:text-red-200'
              : 'bg-gray-100 hover:bg-red-500 hover:text-white border border-black/40 text-black'
          }`}
          title="Excluir"
          aria-label={`Excluir ${tool.name}`}
        >
          <i className="fa-solid fa-trash text-xs"></i>
        </button>
      </div>

      {/* Main Content */}
      <div className="flex flex-col items-center justify-center w-full h-full my-auto space-y-1.5 sm:space-y-2">
        <div
          className={`w-11 h-11 sm:w-13 sm:h-13 rounded-xl flex items-center justify-center overflow-hidden flex-shrink-0 ${
            isDark
              ? 'shadow-lg border border-white/20 bg-slate-900'
              : 'shadow-sm border-2 border-black bg-white'
          }`}
        >
          {tool.image ? (
            <img src={tool.image} alt={tool.name} className="w-full h-full object-cover" />
          ) : (
            <div
              className="w-full h-full flex items-center justify-center"
              style={{ backgroundColor: tool.color || '#3b82f6' }}
            >
              <i className={`${tool.icon || 'fa-solid fa-link'} text-lg sm:text-xl text-white`}></i>
            </div>
          )}
        </div>

        {/* Full name without truncation or color-change hover animations */}
        <h3
          className={`text-xs sm:text-sm font-bold text-center break-words w-full px-1 leading-snug uppercase tracking-tight ${
            isDark ? 'text-slate-100' : 'text-black'
          }`}
        >
          {tool.name}
        </h3>

        <div
          className={`px-2 py-0.5 rounded-full max-w-full ${
            isDark
              ? 'bg-white/5 border border-white/10'
              : 'bg-gray-100 border border-black/20'
          }`}
        >
          <p
            className={`text-[9px] truncate font-mono font-semibold uppercase tracking-wider ${
              isDark ? 'text-slate-400' : 'text-black/65'
            }`}
          >
            {tool.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}
          </p>
        </div>
      </div>
    </div>
  );
};

export default ToolCard;
