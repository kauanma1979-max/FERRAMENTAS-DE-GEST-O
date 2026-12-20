
import React from 'react';
import { useTheme } from '../services/themeContext';

interface ConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
}

const ConfirmModal: React.FC<ConfirmModalProps> = ({ isOpen, onClose, onConfirm, title, message }) => {
  const { isDark } = useTheme();
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div
        className={`absolute inset-0 backdrop-blur-md ${isDark ? 'bg-black/70' : 'bg-black/45'}`}
        onClick={onClose}
      ></div>

      <div
        className={`relative glass-effect w-full max-w-md rounded-[2.5rem] p-10 shadow-2xl fade-in ${
          isDark ? 'bg-[#0d1420]/95 border border-white/15' : 'bg-white border-[3px] border-black'
        }`}
      >
        <div
          className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-8 border ${
            isDark
              ? 'bg-red-500/15 border-red-400/30'
              : 'bg-red-100 border-2 border-red-500'
          }`}
        >
          <i className={`fa-solid fa-trash-can text-3xl ${isDark ? 'text-red-300' : 'text-red-600'}`}></i>
        </div>

        <h2
          className={`text-2xl font-black text-center mb-4 uppercase tracking-tighter italic ${
            isDark ? 'text-white' : 'text-black'
          }`}
        >
          {title}
        </h2>

        <p
          className={`text-center mb-10 text-base font-medium leading-relaxed ${
            isDark ? 'text-slate-300' : 'text-black/75'
          }`}
        >
          {message}
        </p>

        <div className="flex space-x-4">
          <button
            onClick={onClose}
            className={`flex-1 py-4 rounded-2xl font-bold transition-all ${
              isDark
                ? 'bg-white/5 text-slate-100 hover:bg-white/10 border border-white/15'
                : 'bg-gray-100 text-black hover:bg-gray-200 border-2 border-black'
            }`}
          >
            Não, cancelar
          </button>
          <button
            onClick={onConfirm}
            className={`flex-1 py-4 rounded-2xl font-black uppercase tracking-widest transition-all ${
              isDark
                ? 'bg-red-500/90 text-white hover:bg-red-500 shadow-lg shadow-red-500/25 border border-red-400/40'
                : 'bg-red-600 text-white hover:bg-red-700 border-2 border-black shadow-[3px_3px_0px_#111111]'
            }`}
          >
            Sim, excluir
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmModal;
