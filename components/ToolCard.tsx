
import React from 'react';
import { ManagementTool } from '../types';

interface ToolCardProps {
  tool: ManagementTool;
  onEdit: () => void;
  onDelete: () => void;
}

const ToolCard: React.FC<ToolCardProps> = ({ tool, onEdit, onDelete }) => {
  const handleClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('.action-btn')) return;
    window.open(tool.url, '_blank');
  };

  return (
    <div 
      onClick={handleClick}
      className="group relative fade-in glass-effect rounded-3xl p-6 min-h-[220px] h-full flex flex-col items-center justify-between cursor-pointer hover:shadow-[0_25px_50px_rgba(0,0,0,0.12)] transition-all duration-500 hover:-translate-y-2 overflow-hidden border-2 border-transparent hover:border-cyan-200"
    >
      {/* Dynamic Background Glow */}
      <div 
        className="absolute -top-16 -right-16 w-48 h-48 blur-[80px] opacity-0 group-hover:opacity-20 transition-opacity duration-700 rounded-full"
        style={{ backgroundColor: tool.color || '#00f2ff' }}
      ></div>

      <div className="absolute top-4 right-4 flex space-x-2 opacity-0 group-hover:opacity-100 transition-all duration-300 translate-y-2 group-hover:translate-y-0">
        <button 
          onClick={(e) => { e.stopPropagation(); onEdit(); }}
          className="action-btn w-9 h-9 rounded-xl bg-black/5 hover:bg-purple-600 hover:text-white text-black/60 flex items-center justify-center transition-all shadow-sm"
          title="Editar"
        >
          <i className="fa-solid fa-pen-to-square text-sm"></i>
        </button>
        <button 
          onClick={(e) => { e.stopPropagation(); onDelete(); }}
          className="action-btn w-9 h-9 rounded-xl bg-black/5 hover:bg-red-500 hover:text-white text-black/60 flex items-center justify-center transition-all shadow-sm"
          title="Excluir"
        >
          <i className="fa-solid fa-trash text-sm"></i>
        </button>
      </div>

      <div className="flex flex-col items-center py-4 w-full">
        <div 
          className="w-20 h-20 rounded-2xl flex items-center justify-center mb-5 shadow-xl group-hover:scale-110 group-hover:rotate-3 transition-all duration-500 border-2 border-white overflow-hidden bg-gray-50"
          style={{ 
            boxShadow: `0 12px 24px -6px ${tool.color}44`,
          }}
        >
          {tool.image ? (
            <img src={tool.image} alt={tool.name} className="w-full h-full object-cover" />
          ) : (
             <div className="w-full h-full flex items-center justify-center" style={{ backgroundColor: tool.color }}>
                <i className={`${tool.icon || 'fa-solid fa-link'} text-3xl text-white`}></i>
             </div>
          )}
        </div>
        
        <h3 className="text-base sm:text-lg font-black text-black mb-2 group-hover:text-cyan-500 transition-colors uppercase italic tracking-tight text-center break-words w-full px-1 leading-snug">
          {tool.name}
        </h3>
        <div className="bg-black/5 px-3 py-1 rounded-full max-w-full">
          <p className="text-[10px] text-black/40 truncate font-mono font-bold uppercase tracking-wider">
            {tool.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}
          </p>
        </div>
      </div>

      <div className="w-full h-1 bg-black/5 rounded-full mt-4 overflow-hidden">
        <div 
          className="h-full w-0 group-hover:w-full transition-all duration-1000"
          style={{ backgroundColor: tool.color || '#00f2ff' }}
        ></div>
      </div>
    </div>
  );
};

export default ToolCard;
