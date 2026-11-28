import React, { useState } from 'react';
import { ArrowLeftToLine, Blocks, ChevronDown, Laptop, ListTree, PanelRight, Redo2, Settings, Smartphone, Undo2, X } from 'lucide-react';

import logo from '@/assets/checkouter-logo.png';

export function useEditorHistory(initial) {
  const [history, setHistory] = useState({ past:[], value:initial, future:[] });
  return {
    value:history.value,
    reset:value => setHistory({ past:[], value, future:[] }),
    change:update => setHistory(current => {
      const value = typeof update === 'function' ? update(current.value) : update;
      if (Object.is(value,current.value)) return current;
      return { past:[...current.past.slice(-39),current.value], value, future:[] };
    }),
    undo:() => setHistory(current => current.past.length ? {
      past:current.past.slice(0,-1), value:current.past.at(-1), future:[current.value,...current.future]
    } : current),
    redo:() => setHistory(current => current.future.length ? {
      past:[...current.past,current.value], value:current.future[0], future:current.future.slice(1)
    } : current),
    canUndo:Boolean(history.past.length), canRedo:Boolean(history.future.length)
  };
}

export function EditorWorkspace({ name, status, context, tree, panel, inspector, children, device, setDevice,
  save, saveDisabled, saveLabel = 'Salvar', exitHref = '#painel', workspaceClass = '', treeTitle = name, onThemeSettings, checkoutEditorHref, history, message }) {
  const [showTree,setShowTree] = useState(true);
  const [showInspector,setShowInspector] = useState(true);
  const [compactPane,setCompactPane] = useState('preview');
  const compact = window.matchMedia('(max-width: 900px)').matches;
  function togglePane(pane, update) {
    if (compact) setCompactPane(current => current === pane ? 'preview' : pane);
    else update(current => !current);
  }
  return <div className={'design-workspace ' + workspaceClass + ' ' + (showTree ? '' : 'tree-hidden ') + (showInspector ? '' : 'inspector-hidden ') + 'pane-' + compactPane}>
    <header className="design-toolbar">
      <div className="design-tools design-start">
        <a href={exitHref} className="design-icon" title="Sair do editor" aria-label="Sair do editor"><ArrowLeftToLine size={15}/></a>
        <button className={'design-icon ' + (showTree ? 'is-active' : '')} type="button" title="Seções" aria-label="Alternar seções" onClick={() => togglePane('tree',setShowTree)}><ListTree size={16}/></button>
        {onThemeSettings && <button className="design-icon" type="button" aria-label="Configurações do tema" title="Configurações do tema" onClick={() => {
          onThemeSettings();setShowInspector(true);if(compact)setCompactPane('inspector');
        }}><Settings size={16}/></button>}
        {checkoutEditorHref && <a href={checkoutEditorHref} className="design-icon" aria-label="Editor de checkout" title="Editor de checkout"><Blocks size={16}/></a>}
        <button className="design-icon" type="button" title="Propriedades" aria-label="Alternar propriedades" onClick={() => togglePane('inspector',setShowInspector)}><PanelRight size={15}/></button>
      </div>
      <div className="design-context"><span className="design-theme"><span className="design-brand-logo"><img src={logo} alt="Checkouter" /></span>{name}</span><span className="design-status">{status}</span>{context}</div>
      <div className="design-tools design-end">
        <button className="design-icon" type="button" aria-label={device === 'mobile' ? 'Prévia desktop' : 'Prévia mobile'} title={device === 'mobile' ? 'Prévia desktop' : 'Prévia mobile'} onClick={() => {
          setDevice(device === 'mobile' ? 'desktop' : 'mobile'); setCompactPane('preview');
        }}>{device === 'mobile' ? <Laptop size={16}/> : <Smartphone size={15}/>}</button>
        <div className="design-history">
          <button type="button" className="design-icon" aria-label="Desfazer" disabled={!history.canUndo} onClick={history.undo}><Undo2 size={16}/></button>
          <button type="button" className="design-icon" aria-label="Refazer" disabled={!history.canRedo} onClick={history.redo}><Redo2 size={16}/></button>
        </div>
        <button type="button" className="design-save" onClick={save} disabled={saveDisabled}>{saveLabel}</button>
      </div>
    </header>
    <div className="design-panes">
      <aside className="design-tree" aria-label="Seções do editor"><h1>{treeTitle}</h1><div className="design-scroll" onClick={event => { if (event.target.closest('.design-row')) { setShowInspector(true); if (compact) setCompactPane('inspector'); } }}>{tree}</div></aside>
      <main className={'design-canvas ' + (device === 'mobile' ? 'design-mobile' : '')} aria-label="Prévia ao vivo">
        {message && <div className="design-message">{message}</div>}
        <div className="design-document">{children}</div>
      </main>
      <aside className="design-inspector" aria-label="Propriedades"><div className="design-inspector-head"><h2>{panel}</h2><button className="design-icon" type="button" aria-label="Fechar propriedades" onClick={() => {
        if (compact) setCompactPane('preview'); else setShowInspector(false);
      }}><X size={15}/></button></div><div className="design-scroll">{inspector}</div></aside>
    </div>
  </div>;
}

export function EditorRow({ icon:Icon, label, active, onClick, child = false, branch = false }) {
  return <button className={'design-row ' + (child ? 'design-child' : '')} type="button" aria-pressed={Boolean(active)} onClick={onClick}>
    {branch && <ChevronDown size={12}/>}<Icon size={15}/><span>{label}</span>
  </button>;
}





