import React, { useEffect, useId, useState } from 'react';
import { ChevronRightIcon, LayoutSidebarLeftIcon, SearchIcon, SettingsIcon } from '@shopify/polaris-icons';

import logo from '@/assets/checkouter-logo.png';

export type NavItemData = {
  id: string;
  title: string;
  icon: React.ElementType;
  badge?: number | string;
  shortcut?: string;
  children?: NavItemData[];
};

export type NavGroupData = { heading?: string; items: NavItemData[] };

function NavItem({ 
  item, 
  activeId, 
  onSelect,
  level = 0
}: { 
  item: NavItemData; 
  activeId: string; 
  onSelect: (id: string) => void;
  level?: number;
}) {
  const isActive = activeId === item.id;
  const hasChildren = !!item.children;
  const currentChild = item.children?.some(child => child.id === activeId) ?? false;
  const [isOpen, setIsOpen] = useState(currentChild);
  const submenuId = useId();
  useEffect(() => { if (currentChild) setIsOpen(true); }, [activeId, currentChild]);

  const handleClick = () => {
    if (hasChildren) {
      setIsOpen(!isOpen);
    } else {
      onSelect(item.id);
    }
  };

  return (
    <div className="flex flex-col w-full">
      <button type="button" aria-current={isActive ? "page" : undefined} aria-expanded={hasChildren ? isOpen : undefined} aria-controls={hasChildren ? submenuId : undefined}
        className={`sidebar-nav-item w-full text-left group flex items-center justify-between px-2.5 py-[7px] rounded-[6px] cursor-pointer motion-safe:transition-colors motion-safe:duration-200 select-none
          ${isActive 
            ? 'bg-black/5 dark:bg-white/10 text-foreground font-medium' 
            : 'text-muted-foreground hover:bg-black/5 dark:hover:bg-white/5 hover:text-foreground/90'
          }
        `}
        style={{ paddingLeft: `${level * 12 + 10}px` }}
        onClick={handleClick}
      >
        <div className="flex items-center gap-2.5">
          <item.icon 
            className={`w-[16px] h-[16px] transition-colors
              ${isActive ? 'text-foreground' : 'text-muted-foreground/70 group-hover:text-foreground/70'}
            `} 
            fill="currentColor" aria-hidden="true" 
          />
          <span className="text-[13px] tracking-wide truncate">
            {item.title}
          </span>
        </div>
        
        <div className="flex items-center gap-2">
          {item.shortcut && (
             <kbd className="hidden group-hover:inline-flex items-center justify-center h-5 px-1.5 text-[10px] font-medium font-mono text-muted-foreground/60 bg-background/50 border border-border/50 rounded-[4px] shadow-xs">
               {item.shortcut}
             </kbd>
          )}
          {item.badge && (
            <span className="flex items-center justify-center min-w-[20px] h-5 px-1.5 text-[10px] font-medium rounded-full bg-primary/10 text-primary">
              {item.badge}
            </span>
          )}
          {hasChildren && (
            <ChevronRightIcon 
              className={`w-3.5 h-3.5 text-muted-foreground/50 transition-transform duration-200 ${isOpen ? 'rotate-90' : ''}`} 
              fill="currentColor" aria-hidden="true"
            />
          )}
        </div>
      </button>

      {hasChildren && (
        <div 
          id={submenuId} inert={!isOpen} className={`submenu-motion grid ${
            isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
          }`}
        >
          <div className="overflow-hidden min-h-0 relative flex flex-col gap-0.5 mt-0.5">
            <div 
              className="absolute top-0 bottom-0 border-l border-black/5 dark:border-white/5"
              style={{ left: `${level * 12 + 17.5}px` }}
            />
            {item.children!.map(child => (
              <NavItem 
                key={child.id} 
                item={child} 
                activeId={activeId} 
                onSelect={onSelect} 
                level={level + 1} 
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function SidebarNav({ activeId, onSelect, groups, onCollapse }: {
  activeId: string;
  onSelect: (id: string) => void;
  groups: NavGroupData[];
  onCollapse: () => void;
}) {
  return (
    <nav aria-label="Administração" className="dashboard-nav shop-admin-nav">
      <div className="shop-nav-top">
        <a href="/#painel" aria-label="Checkouter" className="shop-logo"><img src={logo} alt="" /></a>
        <button type="button" className="shop-nav-collapse" aria-label="Recolher navegação" title="Recolher navegação" onClick={onCollapse}><LayoutSidebarLeftIcon width={16} height={16} fill="currentColor" aria-hidden="true" /></button>
      </div>
      <button type="button" className="shop-nav-search" onClick={() => onSelect('search')}>
        <SearchIcon width={16} height={16} fill="currentColor" aria-hidden="true" /><span>Pesquisar</span><kbd>Ctrl K</kbd>
      </button>
      <div className="shop-nav-scroll">
        {groups.map(group => (
          <div key={group.heading || group.items[0].id} className="shop-nav-group">
            {group.heading && <div className="shop-nav-heading">{group.heading}<ChevronRightIcon width={12} height={12} fill="currentColor" aria-hidden="true" /></div>}
            {group.items.map(item => <NavItem key={item.id} item={item} activeId={activeId} onSelect={onSelect} />)}
          </div>
        ))}
      </div>
      <div className="shop-nav-footer">
        <button type="button" className="shop-nav-footer-row" aria-current={activeId === 'configuracoes' ? 'page' : undefined} onClick={() => onSelect('configuracoes')}><SettingsIcon width={16} height={16} fill="currentColor" aria-hidden="true" /> Configurações</button>
        <button type="button" className="shop-nav-footer-row" aria-current={activeId === 'minha-loja' ? 'page' : undefined} onClick={() => onSelect('minha-loja')}><span className="shop-nav-avatar" aria-hidden="true">ML</span>A minha loja</button>
      </div>
    </nav>
  );
}



