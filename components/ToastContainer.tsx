
import React from 'react';
import { ToastMessage } from '../types';

interface ToastContainerProps {
  toasts: ToastMessage[];
}

const ToastContainer: React.FC<ToastContainerProps> = ({ toasts }) => {
  return (
    <div className="fixed bottom-10 right-10 z-[100] flex flex-col space-y-3">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`
            fade-in flex items-center space-x-3 px-6 py-4 rounded-2xl glass-effect shadow-2xl border-l-4 min-w-[300px]
            ${toast.type === 'success' ? 'border-l-cyan-400' : ''}
            ${toast.type === 'error' ? 'border-l-red-500' : ''}
            ${toast.type === 'info' ? 'border-l-purple-500' : ''}
          `}
        >
          <div className={`
            w-8 h-8 rounded-full flex items-center justify-center
            ${toast.type === 'success' ? 'bg-cyan-400/20 text-cyan-400' : ''}
            ${toast.type === 'error' ? 'bg-red-500/20 text-red-500' : ''}
            ${toast.type === 'info' ? 'bg-purple-500/20 text-purple-500' : ''}
          `}>
            <i className={`
              ${toast.type === 'success' ? 'fa-solid fa-check' : ''}
              ${toast.type === 'error' ? 'fa-solid fa-xmark' : ''}
              ${toast.type === 'info' ? 'fa-solid fa-info' : ''}
            `}></i>
          </div>
          <span className="text-white font-medium text-sm">{toast.message}</span>
        </div>
      ))}
    </div>
  );
};

export default ToastContainer;
