/** Numbers beside the lines, as courts, reviewers and schools ask for them. They are drawn next to the text, so they are neither copied nor counted with it. */
import { useEffect, useRef } from 'react';
import type { Editor } from '@tiptap/core';
import { linesIn } from './pages.ts';

export function LineNumbers({ editor, every, fresh }: { editor: Editor; every: number; /** Begins again on every page. */ fresh: boolean }) {
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const dom = editor.view.dom as HTMLElement, paper = layer.current!.closest<HTMLElement>('.paper')!; let timer = 0, cost = 0, was = '';
    const draw = () => {
      if (editor.isDestroyed || !layer.current || matchMedia('print').matches) return; const begun = performance.now(), rect = paper.getBoundingClientRect(), zoom = rect.width / (parseFloat(getComputedStyle(paper).width) || 1) || 1, gaps = [...dom.querySelectorAll('.page-gap')].map((g) => g.getBoundingClientRect().top), out: [number, number][] = []; let n = 0, page = 0;
      // Word counts neither the lines of tables nor those of text boxes.
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === 'table' || node.type.name === 'textBox') return false; if (!node.isTextblock) return true; const el = editor.view.nodeDOM(pos); if (!(el instanceof HTMLElement) || !el.offsetHeight) return false;
        for (const l of linesIn(el)) { while (page < gaps.length && l.top >= gaps[page]! - 1) { page++; if (fresh) n = 0; } n++; if (n % every === 0) out.push([Math.round(((l.top + l.bottom) / 2 - rect.top) / zoom), n]); } return false;
      });
      const html = out.map(([y, k]) => `<i style="top:${y}px">${k}</i>`).join(''); if (html !== was) { was = html; layer.current.innerHTML = html; } cost = performance.now() - begun;
    };
    const later = () => { clearTimeout(timer); timer = window.setTimeout(draw, Math.max(60, Math.min(1500, cost * 4))); }, seen = new ResizeObserver(later); seen.observe(dom); editor.on('update', later); editor.on('fields', later); addEventListener('afterprint', later); void document.fonts.ready.then(later); draw();
    return () => { clearTimeout(timer); seen.disconnect(); editor.off('update', later); editor.off('fields', later); removeEventListener('afterprint', later); };
  }, [editor, every, fresh]);
  return <div className="line-numbers" ref={layer} aria-hidden="true" />;
}
