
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
      className="group relative fade-in glass-effect rounded-[2.5rem] p-10 min-h-[300px] flex flex-col items-center justify-between cursor-pointer hover:shadow-[0_40px_80px_rgba(0,0,0,0.15)] transition-all duration-500 hover:-translate-y-4 overflow-hidden border-2 border-transparent hover:border-cyan-200"
    >
      {/* Dynamic Background Glow */}
      <div 
        className="absolute -top-20 -right-20 w-64 h-64 blur-[100px] opacity-0 group-hover:opacity-20 transition-opacity duration-700 rounded-full"
        style={{ backgroundColor: tool.color || '#00f2ff' }}
      ></div>

      <div className="absolute top-6 right-6 flex space-x-3 opacity-0 group-hover:opacity-100 transition-all duration-300 translate-y-2 group-hover:translate-y-0">
        <button 
          onClick={(e) => { e.stopPropagation(); onEdit(); }}
          className="action-btn w-12 h-12 rounded-2xl bg-black/5 hover:bg-purple-600 hover:text-white text-black/60 flex items-center justify-center transition-all shadow-sm"
          title="Editar"
        >
          <i className="fa-solid fa-pen-to-square text-lg"></i>
        </button>
        <button 
          onClick={(e) => { e.stopPropagation(); onDelete(); }}
          className="action-btn w-12 h-12 rounded-2xl bg-black/5 hover:bg-red-500 hover:text-white text-black/60 flex items-center justify-center transition-all shadow-sm"
          title="Excluir"
        >
          <i className="fa-solid fa-trash text-lg"></i>
        </button>
      </div>

      <div className="flex flex-col items-center py-6 w-full">
        <div 
          className="w-28 h-28 rounded-3xl flex items-center justify-center mb-8 shadow-2xl group-hover:scale-110 group-hover:rotate-3 transition-all duration-500 border-4 border-white overflow-hidden bg-gray-50"
          style={{ 
            boxShadow: `0 20px 40px -10px ${tool.color}44`,
          }}
        >
          {tool.image ? (
            <img src={tool.image} alt={tool.name} className="w-full h-full object-cover" />
          ) : (
             <div className="w-full h-full flex items-center justify-center" style={{ backgroundColor: tool.color }}>
                <i className={`${tool.icon || 'fa-solid fa-link'} text-5xl text-white`}></i>
             </div>
          )}
        </div>
        
        <h3 className="text-3xl font-black text-black mb-4 group-hover:text-cyan-500 transition-colors uppercase italic tracking-tighter">
          {tool.name}
        </h3>
        <div className="bg-black/5 px-4 py-2 rounded-full">
          <p className="text-sm text-black/40 truncate max-w-[200px] font-mono font-bold">
            {tool.url.replace(/^https?:\/\//, '')}
          </p>
        </div>
      </div>

      <div className="w-full h-2 bg-black/5 rounded-full mt-6 overflow-hidden">
        <div 
          className="h-full w-0 group-hover:w-full transition-all duration-1000"
          style={{ backgroundColor: tool.color || '#00f2ff' }}
        ></div>
      </div>
    </div>
  );
};

export default ToolCard;
