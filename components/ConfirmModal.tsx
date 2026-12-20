
import React from 'react';

interface ConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
}

const ConfirmModal: React.FC<ConfirmModalProps> = ({ isOpen, onClose, onConfirm, title, message }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div 
        className="absolute inset-0 bg-black/70 backdrop-blur-md"
        onClick={onClose}
      ></div>
      
      <div className="relative glass-effect bg-[#0d1420]/95 w-full max-w-md rounded-[2.5rem] p-10 shadow-2xl border border-white/15 fade-in">
        <div className="w-20 h-20 bg-red-500/15 rounded-full flex items-center justify-center mx-auto mb-8 border border-red-400/30">
          <i className="fa-solid fa-trash-can text-red-300 text-3xl"></i>
        </div>
        
        <h2 className="text-2xl font-black text-white text-center mb-4 uppercase tracking-tighter italic">
          {title}
        </h2>
        
        <p className="text-slate-300 text-center mb-10 text-base font-medium leading-relaxed">
          {message}
        </p>

        <div className="flex space-x-4">
          <button
            onClick={onClose}
            className="flex-1 py-4 rounded-2xl bg-white/5 text-slate-100 font-bold hover:bg-white/10 transition-all border border-white/15"
          >
            Não, cancelar
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 py-4 rounded-2xl bg-red-500/90 text-white font-black uppercase tracking-widest hover:bg-red-500 transition-all shadow-lg shadow-red-500/25 border border-red-400/40"
          >
            Sim, excluir
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmModal;
