import { useEffect, useState } from 'react';
import { FloatingTooltipCard } from './RichTooltip';

function parseTitleAndShortcut(raw: string): { title: string; shortcut?: string } {
  const m = raw.match(/^(.*?)\s*\(((?:Ctrl|Cmd|Alt|Shift|Esc|Enter|Tab|Del)[^)]*)\)$/i);
  if (m && m[1].trim()) {
    return { title: m[1].trim(), shortcut: m[2].trim() };
  }
  return { title: raw };
}

export function GlobalRichTooltip() {
  const [tip, setTip] = useState<{
    rect: DOMRect;
    title: string;
    shortcut?: string;
  } | null>(null);

  useEffect(() => {
    let activeEl: HTMLElement | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const clearTip = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      activeEl = null;
      setTip(null);
    };

    const onMouseOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest) return;
      const el = target.closest<HTMLElement>('[title], [data-rich-title]');
      if (!el) {
        clearTip();
        return;
      }
      // Suppress native browser tooltip permanently on hover
      const nativeTitle = el.getAttribute('title');
      if (nativeTitle) {
        el.setAttribute('data-rich-title', nativeTitle);
        el.removeAttribute('title');
      }
      const text = el.getAttribute('data-rich-title')?.trim();
      if (!text) {
        clearTip();
        return;
      }
      if (activeEl === el) return;
      clearTip();
      activeEl = el;
      const parsed = parseTitleAndShortcut(text);
      timer = setTimeout(() => {
        if (!document.body.contains(el)) return;
        setTip({
          rect: el.getBoundingClientRect(),
          title: parsed.title,
          shortcut: parsed.shortcut,
        });
      }, 220);
    };

    const onMouseOut = (e: MouseEvent) => {
      if (!activeEl) return;
      const related = e.relatedTarget as Node | null;
      if (related && activeEl.contains(related)) return;
      clearTip();
    };

    document.addEventListener('mouseover', onMouseOver, true);
    document.addEventListener('mouseout', onMouseOut, true);
    document.addEventListener('mousedown', clearTip, true);
    document.addEventListener('keydown', clearTip, true);
    window.addEventListener('scroll', clearTip, true);

    return () => {
      clearTip();
      document.removeEventListener('mouseover', onMouseOver, true);
      document.removeEventListener('mouseout', onMouseOut, true);
      document.removeEventListener('mousedown', clearTip, true);
      document.removeEventListener('keydown', clearTip, true);
      window.removeEventListener('scroll', clearTip, true);
    };
  }, []);

  if (!tip) return null;

  return (
    <FloatingTooltipCard
      rect={tip.rect}
      title={tip.title}
      shortcut={tip.shortcut}
    />
  );
}
