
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
        className="absolute inset-0 bg-black/40 backdrop-blur-md"
        onClick={onClose}
      ></div>
      
      <div className="relative glass-effect bg-white w-full max-w-md rounded-[2.5rem] p-10 shadow-[0_40px_80px_rgba(0,0,0,0.2)] border border-black/5 fade-in">
        <div className="w-20 h-20 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-8 shadow-inner border border-red-100">
          <i className="fa-solid fa-trash-can text-red-500 text-3xl"></i>
        </div>
        
        <h2 className="text-2xl font-black text-black text-center mb-4 uppercase tracking-tighter italic">
          {title}
        </h2>
        
        <p className="text-black/50 text-center mb-10 text-base font-medium leading-relaxed">
          {message}
        </p>

        <div className="flex space-x-4">
          <button
            onClick={onClose}
            className="flex-1 py-4 rounded-2xl bg-gray-50 text-black font-bold hover:bg-gray-100 transition-all border border-black/5"
          >
            Não, cancelar
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 py-4 rounded-2xl bg-red-500 text-white font-black uppercase tracking-widest hover:bg-red-600 transition-all shadow-lg shadow-red-500/30"
          >
            Sim, excluir
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmModal;
