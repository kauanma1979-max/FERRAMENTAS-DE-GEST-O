
import React from 'react';
import { ToastMessage } from '../types';
import { useTheme } from '../services/themeContext';

interface ToastContainerProps {
  toasts: ToastMessage[];
}

const ToastContainer: React.FC<ToastContainerProps> = ({ toasts }) => {
  const { isDark } = useTheme();
  return (
    <div className="fixed bottom-10 right-10 z-[100] flex flex-col space-y-3">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`
            fade-in flex items-center space-x-3 px-6 py-4 rounded-2xl glass-effect shadow-2xl border-l-4 min-w-[300px]
            ${toast.type === 'success' ? (isDark ? 'border-l-teal-400' : 'border-l-emerald-500') : ''}
            ${toast.type === 'error' ? (isDark ? 'border-l-red-400' : 'border-l-red-500') : ''}
            ${toast.type === 'info' ? (isDark ? 'border-l-purple-400' : 'border-l-purple-600') : ''}
          `}
        >
          <div
            className={`
              w-8 h-8 rounded-full flex items-center justify-center
              ${toast.type === 'success' ? (isDark ? 'bg-teal-400/20 text-teal-300' : 'bg-emerald-100 text-emerald-700') : ''}
              ${toast.type === 'error' ? (isDark ? 'bg-red-400/20 text-red-300' : 'bg-red-100 text-red-700') : ''}
              ${toast.type === 'info' ? (isDark ? 'bg-purple-400/20 text-purple-300' : 'bg-purple-100 text-purple-700') : ''}
            `}
          >
            <i
              className={`
                ${toast.type === 'success' ? 'fa-solid fa-check' : ''}
                ${toast.type === 'error' ? 'fa-solid fa-xmark' : ''}
                ${toast.type === 'info' ? 'fa-solid fa-info' : ''}
              `}
            ></i>
          </div>
          <span className={`font-medium text-sm ${isDark ? 'text-white' : 'text-black'}`}>
            {toast.message}
          </span>
        </div>
      ))}
    </div>
  );
};

export default ToastContainer;
