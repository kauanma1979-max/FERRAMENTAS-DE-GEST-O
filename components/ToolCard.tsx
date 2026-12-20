
import React from 'react';
import { ManagementTool } from '../types';

interface ToolCardProps {
  tool: ManagementTool;
  onEdit: () => void;
  onDelete: () => void;
  onMove: () => void;
  isDropTarget?: boolean;
}

const ToolCard: React.FC<ToolCardProps> = ({
  tool,
  onEdit,
  onDelete,
  onMove,
  isDropTarget = false,
}) => {
  const handleClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('.action-btn')) return;
    window.open(tool.url, '_blank');
  };

  return (
    <div 
      onClick={handleClick}
      className={`group relative fade-in glass-effect rounded-2xl p-3 sm:p-4 aspect-square w-full flex flex-col items-center justify-between cursor-pointer shadow-sm hover:shadow-md transition-shadow duration-200 overflow-hidden border ${
        isDropTarget ? 'border-cyan-500 ring-2 ring-cyan-400/60' : 'border-black/10'
      }`}
    >
      {/* Action Buttons */}
      <div className="absolute top-2 right-2 flex space-x-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity duration-200 z-10">
        <button 
          type="button"
          onClick={(e) => { e.stopPropagation(); onMove(); }}
          className="action-btn w-7 h-7 rounded-lg bg-black/10 hover:bg-black/20 text-black flex items-center justify-center transition-colors"
          title="Mover para pasta"
          aria-label={`Mover ${tool.name} para pasta`}
        >
          <i className="fa-solid fa-folder-open text-[11px]"></i>
        </button>
        <button 
          type="button"
          onClick={(e) => { e.stopPropagation(); onEdit(); }}
          className="action-btn w-7 h-7 rounded-lg bg-black/10 hover:bg-black/20 text-black flex items-center justify-center transition-colors"
          title="Editar"
          aria-label={`Editar ${tool.name}`}
        >
          <i className="fa-solid fa-pen-to-square text-xs"></i>
        </button>
        <button 
          type="button"
          onClick={(e) => { e.stopPropagation(); onDelete(); }}
          className="action-btn w-7 h-7 rounded-lg bg-black/10 hover:bg-red-500 hover:text-white text-black flex items-center justify-center transition-colors"
          title="Excluir"
          aria-label={`Excluir ${tool.name}`}
        >
          <i className="fa-solid fa-trash text-xs"></i>
        </button>
      </div>

      {/* Main Content */}
      <div className="flex flex-col items-center justify-center w-full h-full my-auto space-y-1.5 sm:space-y-2">
        <div 
          className="w-11 h-11 sm:w-13 sm:h-13 rounded-xl flex items-center justify-center shadow-md border border-white/40 overflow-hidden bg-gray-50 flex-shrink-0"
        >
          {tool.image ? (
            <img src={tool.image} alt={tool.name} className="w-full h-full object-cover" />
          ) : (
             <div className="w-full h-full flex items-center justify-center" style={{ backgroundColor: tool.color || '#3b82f6' }}>
                <i className={`${tool.icon || 'fa-solid fa-link'} text-lg sm:text-xl text-white`}></i>
             </div>
          )}
        </div>
        
        {/* Full name without truncation or color-change hover animations */}
        <h3 className="text-xs sm:text-sm font-bold text-black text-center break-words w-full px-1 leading-snug uppercase tracking-tight">
          {tool.name}
        </h3>

        <div className="bg-black/5 px-2 py-0.5 rounded-full max-w-full">
          <p className="text-[9px] text-black/50 truncate font-mono font-semibold uppercase tracking-wider">
            {tool.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}
          </p>
        </div>
      </div>
    </div>
  );
};

export default ToolCard;
