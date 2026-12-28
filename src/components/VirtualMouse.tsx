import { useRef, useState } from 'react';
import { MousePointer2, MousePointerClick, Minus, Plus, X } from 'lucide-react';

export function VirtualMouse() {
  const [enabled, setEnabled] = useState(false);
  const [position, setPosition] = useState({ x: Math.round(window.innerWidth / 2), y: Math.round(window.innerHeight / 2) });
  const [dragging, setDragging] = useState(false);
  const lastRef = useRef<{ x: number; y: number } | null>(null);
  const movePointer = (dx: number, dy: number) => setPosition((p) => ({ x: Math.max(4, Math.min(window.innerWidth - 4, p.x + dx)), y: Math.max(4, Math.min(window.innerHeight - 4, p.y + dy)) }));
  const clickAtCursor = (button: number) => {
    const target = document.elementFromPoint(position.x, position.y) as HTMLElement | null;
    if (!target || target.closest('[data-virtual-mouse]')) return;
    if (button === 2) target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: position.x, clientY: position.y, button: 2 }));
    else target.click?.();
  };
  const scrollAtCursor = (amount: number) => {
    const target = document.elementFromPoint(position.x, position.y) as HTMLElement | null;
    const scrollable = target?.closest<HTMLElement>('.overflow-y-auto, .overflow-auto, [data-scrollable]');
    if (scrollable) scrollable.scrollBy({ top: amount, behavior: 'smooth' });
    else window.scrollBy({ top: amount, behavior: 'smooth' });
  };
  return <>
    {enabled && <div aria-hidden='true' className='fixed z-[90] pointer-events-none' style={{ left: position.x, top: position.y, transform: 'translate(-2px, -2px)' }}><MousePointer2 className='w-7 h-7 text-white fill-[#e11d48] drop-shadow-[0_2px_3px_rgba(0,0,0,0.95)]' strokeWidth={2.2} /></div>}
    <div data-virtual-mouse className='fixed z-[100] right-3 top-1/2 -translate-y-1/2 flex flex-col items-end gap-2 pointer-events-auto select-none'>
      {!enabled ? <button type='button' onClick={() => setEnabled(true)} aria-label='Enable virtual mouse' className='flex items-center gap-2 rounded-full border border-[#475569] bg-[#171c27]/95 px-3 py-2.5 text-xs font-semibold text-white shadow-xl'><MousePointer2 className='h-4 w-4 text-rose-400' />Mouse</button> :
      <div className='w-[184px] rounded-2xl border border-[#3b4658] bg-[#111722]/95 p-3 text-white shadow-2xl backdrop-blur'>
        <div className='mb-2 flex items-center justify-between'><span className='text-[11px] font-semibold tracking-wide text-slate-200'>VIRTUAL MOUSE</span><button type='button' onClick={() => { setEnabled(false); setDragging(false); }} aria-label='Close virtual mouse' className='rounded-md p-1 text-slate-300 hover:bg-slate-700'><X className='h-4 w-4' /></button></div>
        <div onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); lastRef.current = { x: e.clientX, y: e.clientY }; setDragging(true); }} onPointerMove={(e) => { if (!dragging || !lastRef.current) return; const dx = e.clientX - lastRef.current.x; const dy = e.clientY - lastRef.current.y; lastRef.current = { x: e.clientX, y: e.clientY }; movePointer(dx * 2.2, dy * 2.2); }} onPointerUp={() => { setDragging(false); lastRef.current = null; }} onPointerCancel={() => { setDragging(false); lastRef.current = null; }} className='mx-auto flex h-[104px] w-[104px] touch-none items-center justify-center rounded-full border border-slate-500 bg-slate-800 shadow-inner' aria-label='Touch and drag to move cursor'><div className={'h-9 w-9 rounded-full border border-rose-300/80 bg-rose-500/20 ' + (dragging ? 'scale-90' : '')} /></div>
        <div className='mt-2 grid grid-cols-2 gap-2'><button type='button' onClick={() => clickAtCursor(0)} className='flex items-center justify-center gap-1 rounded-lg bg-rose-600 px-2 py-2 text-xs font-semibold'><MousePointerClick className='h-3.5 w-3.5' />Click</button><button type='button' onClick={() => clickAtCursor(2)} className='rounded-lg bg-slate-700 px-2 py-2 text-xs font-semibold'>Right</button><button type='button' onClick={() => scrollAtCursor(-260)} className='flex items-center justify-center gap-1 rounded-lg bg-slate-800 px-2 py-2 text-[11px]'><Plus className='h-3 w-3' />Scroll</button><button type='button' onClick={() => scrollAtCursor(260)} className='flex items-center justify-center gap-1 rounded-lg bg-slate-800 px-2 py-2 text-[11px]'><Minus className='h-3 w-3' />Scroll</button></div>
        <p className='mt-2 text-center text-[10px] text-slate-400'>Geser pad untuk arahkan · Click untuk pilih</p>
      </div>}
    </div>
  </>;
}