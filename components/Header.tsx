import React, { useRef } from 'react';
import { useTheme } from '../services/themeContext';

interface HeaderProps {
  onAdd: () => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onGoHome: () => void;
}

const Header: React.FC<HeaderProps> = ({ onAdd, onExport, onImport, onGoHome }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { isDark, toggleTheme } = useTheme();

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImport(file);
      e.target.value = '';
    }
  };

  return (
    <header className="w-full px-4 pt-6 sm:pt-8 pb-2">
      <div className="brutalist-card rounded-2xl max-w-4xl mx-auto px-5 sm:px-8 py-5 sm:py-6 flex flex-col items-center text-center gap-4">
        <button
          type="button"
          onClick={onGoHome}
          className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 group focus:outline-none"
          aria-label="Voltar à página inicial"
        >
          <div
            className={`w-12 h-12 sm:w-14 sm:h-14 rounded-xl flex items-center justify-center flex-shrink-0 ${
              isDark
                ? 'bg-gradient-to-br from-teal-400/20 to-purple-500/20 border border-teal-400/40 shadow-[0_0_24px_-6px_rgba(45,212,191,0.45)]'
                : 'bg-[#F8C34D] border-2 border-black shadow-[3px_3px_0px_#111111]'
            }`}
          >
            <i
              className={`fa-solid fa-briefcase text-2xl sm:text-3xl ${
                isDark ? 'text-teal-300' : 'text-black'
              }`}
              aria-hidden="true"
            ></i>
          </div>
          <div className="text-center sm:text-left">
            <h1
              className={`text-2xl sm:text-4xl font-black tracking-tight uppercase italic leading-none ${
                isDark ? 'text-white' : 'text-black'
              }`}
            >
              <span
                className={
                  isDark
                    ? 'bg-gradient-to-r from-emerald-300 via-teal-300 to-cyan-300 bg-clip-text text-transparent'
                    : 'text-black'
                }
              >
                Ferramentas
              </span>{' '}
              <span
                className={`px-2 py-0.5 rounded-lg inline-block mt-1 sm:mt-0 ${
                  isDark
                    ? 'text-white bg-white/10 border border-white/15'
                    : 'text-black bg-[#F8C34D] border-2 border-black'
                }`}
              >
                de Gestão
              </span>
            </h1>
            <p
              className={`text-xs sm:text-sm font-semibold uppercase tracking-widest mt-1.5 ${
                isDark ? 'text-slate-400' : 'text-black/65'
              }`}
            >
              Painel central de links e categorias
            </p>
          </div>
        </button>

        <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 pt-1">
          {/* Botões discretos de Backup / Importação JSON */}
          <div
            className={`flex items-center rounded-xl p-1 ${
              isDark
                ? 'bg-white/5 border border-white/15'
                : 'bg-gray-100 border-2 border-black'
            }`}
          >
            <button
              type="button"
              onClick={onExport}
              className={`w-9 h-9 flex items-center justify-center rounded-lg transition-colors ${
                isDark
                  ? 'text-slate-200 hover:text-teal-300 hover:bg-white/10'
                  : 'text-black hover:bg-[#F8C34D]'
              }`}
              title="Backup (JSON)"
              aria-label="Exportar backup JSON"
            >
              <i className="fa-solid fa-arrow-down-long text-sm" aria-hidden="true"></i>
            </button>
            <div className={`w-px h-5 mx-0.5 ${isDark ? 'bg-white/15' : 'bg-black/25'}`}></div>
            <button
              type="button"
              onClick={handleImportClick}
              className={`w-9 h-9 flex items-center justify-center rounded-lg transition-colors ${
                isDark
                  ? 'text-slate-200 hover:text-purple-300 hover:bg-white/10'
                  : 'text-black hover:bg-[#F8C34D]'
              }`}
              title="Restaurar (JSON)"
              aria-label="Importar backup JSON"
            >
              <i className="fa-solid fa-arrow-up-long text-sm" aria-hidden="true"></i>
            </button>
            <input
              type="file"
              ref={fileInputRef}
              className="hidden"
              accept=".json"
              onChange={handleFileChange}
            />
          </div>

          {/* Botão alternar Tema Claro / Escuro */}
          <button
            type="button"
            onClick={toggleTheme}
            title={isDark ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
            aria-label={isDark ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
            aria-pressed={isDark}
            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all active:scale-95 ${
              isDark
                ? 'bg-white/5 hover:bg-white/12 border border-white/15 text-amber-300 shadow-[0_0_16px_-6px_rgba(251,191,36,0.45)]'
                : 'bg-white hover:bg-[#F8C34D] border-2 border-black text-black shadow-[3px_3px_0px_#111111] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none'
            }`}
          >
            <i
              className={`fa-solid ${isDark ? 'fa-sun' : 'fa-moon'} text-base`}
              aria-hidden="true"
            ></i>
          </button>

          <button
            type="button"
            onClick={onAdd}
            className={`px-5 sm:px-6 py-2.5 rounded-xl font-black uppercase tracking-wider text-xs sm:text-sm transition-all flex items-center gap-2 ${
              isDark
                ? 'bg-gradient-to-r from-teal-500/90 to-emerald-500/90 hover:from-teal-400 hover:to-emerald-400 text-slate-950 border border-teal-300/50 shadow-[0_0_24px_-6px_rgba(45,212,191,0.5)] active:scale-[0.98]'
                : 'bg-[#F8C34D] hover:bg-[#f5b62c] text-black border-2 border-black shadow-[3px_3px_0px_#111111] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none'
            }`}
          >
            <i className="fa-solid fa-plus-circle text-base" aria-hidden="true"></i>
            <span>Adicionar</span>
          </button>
        </div>
      </div>
    </header>
  );
};

export default Header;
