
import React, { useRef } from 'react';

interface HeaderProps {
  onAdd: () => void;
  onExport: () => void;
  onImport: (file: File) => void;
}

const Header: React.FC<HeaderProps> = ({ onAdd, onExport, onImport }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImport(file);
      // Reset input value to allow importing the same file again if needed
      e.target.value = '';
    }
  };

  return (
    <header className="header-animated h-24 flex items-center shadow-2xl sticky top-0 z-40 px-8">
      <div className="container mx-auto flex justify-between items-center">
        <div className="flex items-center space-x-4">
          <div className="bg-black p-3 rounded-2xl shadow-2xl border border-white/20 transform -rotate-3">
            <i className="fa-solid fa-briefcase text-cyan-400 text-3xl"></i>
          </div>
          <h1 className="text-3xl font-black tracking-tight text-white uppercase italic drop-shadow-lg">
            Ferramentas <span className="text-black bg-white px-2 rounded-lg">de Gestão</span>
          </h1>
        </div>
        
        <div className="flex items-center space-x-4">
          {/* Discrete Backup/Restore Buttons */}
          <div className="flex items-center bg-black/20 backdrop-blur-md rounded-2xl p-1.5 border border-white/10">
            <button 
              onClick={onExport}
              className="w-10 h-10 flex items-center justify-center text-white/70 hover:text-cyan-400 hover:bg-white/10 rounded-xl transition-all"
              title="Backup (JSON)"
            >
              <i className="fa-solid fa-arrow-down-long text-sm"></i>
            </button>
            <div className="w-px h-6 bg-white/10 mx-1"></div>
            <button 
              onClick={handleImportClick}
              className="w-10 h-10 flex items-center justify-center text-white/70 hover:text-purple-400 hover:bg-white/10 rounded-xl transition-all"
              title="Restaurar (JSON)"
            >
              <i className="fa-solid fa-arrow-up-long text-sm"></i>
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
            onClick={onAdd}
            className="bg-black hover:bg-white hover:text-black text-white px-8 py-3 rounded-2xl font-black uppercase tracking-widest text-sm transition-all duration-500 transform hover:scale-105 active:scale-95 shadow-2xl flex items-center space-x-3 border-2 border-transparent hover:border-black"
          >
            <i className="fa-solid fa-plus-circle text-lg"></i>
            <span>Adicionar</span>
          </button>
        </div>
      </div>
    </header>
  );
};

export default Header;
