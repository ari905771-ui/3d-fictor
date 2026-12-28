import { useEffect, useRef, useState } from 'react';
import { MousePointer2, MousePointerClick, Minus, Plus, X } from 'lucide-react';

type Point = { x: number; y: number };

export function VirtualMouse() {
  const [enabled, setEnabled] = useState(false);
  const [position, setPosition] = useState<Point>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const lastRef = useRef<Point | null>(null);

  useEffect(() => {
    const center = () => setPosition({ x: Math.round(window.innerWidth / 2), y: Math.round(window.innerHeight / 2) });
    center();
    window.addEventListener('resize', center);
    return () => window.removeEventListener('resize', center);
  }, []);

  const movePointer = (dx: number, dy: number) => {
    setPosition((p) => ({
      x: Math.max(2, Math.min(window.innerWidth - 2, p.x + dx)),
      y: Math.max(2, Math.min(window.innerHeight - 2, p.y + dy)),
    }));
  };

  const clickAtCursor = (button: number) => {
    const target = document.elementFromPoint(position.x, position.y) as HTMLElement | null;
    if (!target || target.closest('[data-virtual-mouse]')) return;
    const common = { bubbles: true, cancelable: true, composed: true, clientX: position.x, clientY: position.y, button };
    if (button === 2) {
      target.dispatchEvent(new MouseEvent('contextmenu', common));
      return;
    }
    target.dispatchEvent(new PointerEvent('pointerdown', { ...common, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
    target.dispatchEvent(new MouseEvent('mousedown', common));
    target.dispatchEvent(new PointerEvent('pointerup', { ...common, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
    target.dispatchEvent(new MouseEvent('mouseup', common));
    target.dispatchEvent(new MouseEvent('click', { ...common, detail: 1 }));
  };

  const scrollAtCursor = (amount: number) => {
    const target = document.elementFromPoint(position.x, position.y);
    let node = target as HTMLElement | null;
    while (node && node !== document.body) {
      const style = window.getComputedStyle(node);
      if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight) {
        node.scrollBy({ top: amount, behavior: 'smooth' });
        return;
      }
      node = node.parentElement;
    }
    window.scrollBy({ top: amount, behavior: 'smooth' });
  };

  return <>
    {enabled && <div aria-hidden='true' className='fixed z-[90] pointer-events-none will-change-transform' style={{ left: position.x, top: position.y, transform: 'translate(-2px, -2px)' }}>
      <MousePointer2 className='h-7 w-7 text-white fill-[#e11d48] drop-shadow-[0_2px_3px_rgba(0,0,0,0.95)]' strokeWidth={2.2} />
    </div>}
    <div data-virtual-mouse className='fixed z-[100] right-3 top-1/2 -translate-y-1/2 flex flex-col items-end gap-2 pointer-events-auto select-none'>
      {!enabled ? <button type='button' onClick={() => setEnabled(true)} aria-label='Enable virtual mouse' className='flex items-center gap-2 rounded-full border border-[#475569] bg-[#171c27]/95 px-3 py-2.5 text-xs font-semibold text-white shadow-xl transition-colors hover:bg-[#252d3c]'>
        <MousePointer2 className='h-4 w-4 text-rose-400' />Mouse
      </button> : <div className='w-[212px] rounded-2xl border border-[#3b4658] bg-[#111722]/95 p-3 text-white shadow-2xl backdrop-blur-md'>
        <div className='mb-3 flex items-center justify-between'>
          <span className='text-xs font-semibold tracking-wide text-slate-200'>VIRTUAL MOUSE</span>
          <button type='button' onClick={() => { setEnabled(false); setDragging(false); lastRef.current = null; }} aria-label='Close virtual mouse' className='rounded-md p-1.5 text-slate-300 transition-colors hover:bg-slate-700'><X className='h-4 w-4' /></button>
        </div>
        <div
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); lastRef.current = { x: e.clientX, y: e.clientY }; setDragging(true); }}
          onPointerMove={(e) => {
            if (!dragging || !lastRef.current) return;
            const dx = e.clientX - lastRef.current.x;
            const dy = e.clientY - lastRef.current.y;
            lastRef.current = { x: e.clientX, y: e.clientY };
            movePointer(dx * 1.65, dy * 1.65);
          }}
          onPointerUp={() => { setDragging(false); lastRef.current = null; }}
          onPointerCancel={() => { setDragging(false); lastRef.current = null; }}
          className='mx-auto flex h-[124px] w-[124px] touch-none items-center justify-center rounded-full border border-slate-500 bg-gradient-to-br from-slate-700 to-slate-900 shadow-inner active:border-rose-400'
          aria-label='Touch and drag to move desktop cursor'
        >
          <div className={'h-10 w-10 rounded-full border border-rose-300/80 bg-rose-500/20 transition-transform ' + (dragging ? 'scale-90' : 'scale-100')} />
        </div>
        <div className='mt-3 grid grid-cols-2 gap-2'>
          <button type='button' onClick={() => clickAtCursor(0)} className='flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-2 py-2.5 text-xs font-semibold transition-colors hover:bg-rose-500 active:scale-[0.98]'><MousePointerClick className='h-4 w-4' />Left Click</button>
          <button type='button' onClick={() => clickAtCursor(2)} className='min-h-10 rounded-lg bg-slate-700 px-2 py-2.5 text-xs font-semibold transition-colors hover:bg-slate-600 active:scale-[0.98]'>Right Click</button>
          <button type='button' onClick={() => scrollAtCursor(-280)} className='flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-slate-800 px-2 py-2 text-xs transition-colors hover:bg-slate-700'><Plus className='h-3.5 w-3.5' />Scroll Up</button>
          <button type='button' onClick={() => scrollAtCursor(280)} className='flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-slate-800 px-2 py-2 text-xs transition-colors hover:bg-slate-700'><Minus className='h-3.5 w-3.5' />Scroll Down</button>
        </div>
        <p className='mt-3 text-center text-[10px] text-slate-400'>Geser touchpad untuk menggerakkan pointer seperti PC.</p>
      </div>}
    </div>
  </>;
}
