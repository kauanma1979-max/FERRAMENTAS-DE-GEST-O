import React, { useRef } from 'react';

interface HeaderProps {
  onAdd: () => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onGoHome: () => void;
}

const Header: React.FC<HeaderProps> = ({ onAdd, onExport, onImport, onGoHome }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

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
          <div className="w-12 h-12 sm:w-14 sm:h-14 bg-gradient-to-br from-teal-400/20 to-purple-500/20 rounded-xl border border-teal-400/40 shadow-[0_0_24px_-6px_rgba(45,212,191,0.45)] flex items-center justify-center flex-shrink-0">
            <i className="fa-solid fa-briefcase text-teal-300 text-2xl sm:text-3xl" aria-hidden="true"></i>
          </div>
          <div className="text-center sm:text-left">
            <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white uppercase italic leading-none">
              <span className="bg-gradient-to-r from-emerald-300 via-teal-300 to-cyan-300 bg-clip-text text-transparent">
                Ferramentas
              </span>{' '}
              <span className="text-white px-2 py-0.5 rounded-lg bg-white/10 border border-white/15 inline-block mt-1 sm:mt-0">
                de Gestão
              </span>
            </h1>
            <p className="text-xs sm:text-sm font-semibold text-slate-400 uppercase tracking-widest mt-1.5">
              Painel central de links e categorias
            </p>
          </div>
        </button>

        <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 pt-1">
          {/* Botões discretos de Backup / Importação JSON */}
          <div className="flex items-center bg-white/5 rounded-xl p-1 border border-white/15">
            <button
              type="button"
              onClick={onExport}
              className="w-9 h-9 flex items-center justify-center text-slate-200 hover:text-teal-300 hover:bg-white/10 rounded-lg transition-colors"
              title="Backup (JSON)"
              aria-label="Exportar backup JSON"
            >
              <i className="fa-solid fa-arrow-down-long text-sm" aria-hidden="true"></i>
            </button>
            <div className="w-px h-5 bg-white/15 mx-0.5"></div>
            <button
              type="button"
              onClick={handleImportClick}
              className="w-9 h-9 flex items-center justify-center text-slate-200 hover:text-purple-300 hover:bg-white/10 rounded-lg transition-colors"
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

          <button
            type="button"
            onClick={onAdd}
            className="bg-gradient-to-r from-teal-500/90 to-emerald-500/90 hover:from-teal-400 hover:to-emerald-400 text-slate-950 px-5 sm:px-6 py-2.5 rounded-xl font-black uppercase tracking-wider text-xs sm:text-sm border border-teal-300/50 shadow-[0_0_24px_-6px_rgba(45,212,191,0.5)] active:scale-[0.98] transition-all flex items-center gap-2"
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
