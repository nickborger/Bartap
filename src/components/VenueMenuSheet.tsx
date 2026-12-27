import React, { useEffect, useRef } from 'react';
import { ExternalLink, FileText, UtensilsCrossed, X } from 'lucide-react';
import { VenueMenu } from '../types.ts';
import { menuHasContent } from '../services/menuService.ts';

/** The menu button label for a venue ("Rustic Grub Full Menu" for The Hub, else "Full Menu"). */
export const menuButtonLabel = (menu?: VenueMenu) => menu?.buttonLabel?.trim() || 'Full Menu';

/** Big copper button that opens the full menu. Renders nothing when the venue has no menu. */
export const FullMenuButton: React.FC<{ menu?: VenueMenu; onOpen: () => void; className?: string }> = ({
  menu,
  onOpen,
  className = '',
}) => {
  if (!menuHasContent(menu)) return null;
  const text = menuButtonLabel(menu);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`w-full inline-flex items-center justify-center gap-2 min-h-[52px] px-4 py-3 rounded-xl bg-copper hover:bg-tan text-ink text-sm sm:text-base font-extrabold tracking-wide uppercase shadow-lg shadow-copper/30 ring-2 ring-tan/40 hover:ring-tan transition-all duration-150 active:scale-[0.98] cursor-pointer ${className}`}
      aria-label={`Open ${text}`}
      data-testid="full-menu-button"
    >
      <UtensilsCrossed className="w-5 h-5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words text-center">{text}</span>
      <span aria-hidden="true" className="text-lg leading-none shrink-0">→</span>
    </button>
  );
};

interface VenueMenuSheetProps {
  menu: VenueMenu;
  venueName: string;
  onClose: () => void;
}

/** Full-screen menu (sheet on phones, centered panel on laptops). */
export const VenueMenuSheet: React.FC<VenueMenuSheetProps> = ({ menu, venueName, onClose }) => {
  const bodyRef = useRef<HTMLDivElement>(null);
  const sections = (menu.sections || []).filter((s) => (s.items || []).length > 0);
  const title = menu.title?.trim() || venueName;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const jumpTo = (id: string) => {
    const el = bodyRef.current?.querySelector<HTMLElement>(`[data-section="${id}"]`);
    if (el && bodyRef.current) bodyRef.current.scrollTo({ top: el.offsetTop - 8, behavior: 'smooth' });
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-stretch sm:items-center justify-center bg-black/85 backdrop-blur-md sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={`${title} menu`}
      onClick={onClose}
      data-testid="venue-menu-sheet"
    >
      <div
        className="relative w-full sm:max-w-2xl h-full sm:h-auto sm:max-h-[90vh] flex flex-col bg-neutral-950 sm:rounded-3xl border-0 sm:border border-neutral-800 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-4 sm:px-6 pt-4 pb-3 border-b border-neutral-800 bg-neutral-950">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-copper">Full Menu</div>
              <h2 className="text-xl sm:text-2xl font-black text-white break-words leading-tight">{title}</h2>
              {menu.note && <p className="text-xs text-neutral-400 mt-1 break-words">{menu.note}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 w-10 h-10 rounded-full bg-neutral-900 border border-neutral-800 hover:border-copper text-neutral-200 flex items-center justify-center cursor-pointer"
              aria-label="Close menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          {sections.length > 1 && (
            <nav className="mt-3 -mx-4 sm:-mx-6 px-4 sm:px-6 flex gap-2 overflow-x-auto scrollbar-none" aria-label="Menu sections">
              {sections.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => jumpTo(s.id)}
                  className="shrink-0 px-3 py-1.5 rounded-full bg-neutral-900 border border-neutral-800 hover:border-copper text-xs font-semibold text-neutral-200 whitespace-nowrap cursor-pointer"
                >
                  {s.title}
                </button>
              ))}
            </nav>
          )}
        </div>

        {/* Body */}
        <div ref={bodyRef} className="relative flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 space-y-6">
          {sections.map((s) => (
            <section key={s.id} data-section={s.id} className="space-y-2">
              <div className="flex items-end gap-3 border-b border-copper/40 pb-1.5">
                <h3 className="text-sm font-black uppercase tracking-wider text-copper break-words min-w-0">{s.title}</h3>
              </div>
              {s.note && <p className="text-[11px] text-neutral-500 break-words">{s.note}</p>}
              <ul className="divide-y divide-neutral-900">
                {s.items.map((item) => (
                  <li key={item.id} className="py-2.5 min-w-0">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-sm sm:text-base font-bold text-white break-words min-w-0">{item.name}</span>
                      {item.price && (
                        <span className="shrink-0 text-sm sm:text-base font-bold text-tan tabular-nums max-w-[45%] text-right break-words">
                          {item.price}
                        </span>
                      )}
                    </div>
                    {item.description && (
                      <p className="text-xs sm:text-sm text-neutral-400 mt-0.5 break-words leading-snug">{item.description}</p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}

          {menu.fileUrl && (
            <section className="space-y-2">
              {sections.length > 0 && (
                <h3 className="text-sm font-black uppercase tracking-wider text-copper border-b border-copper/40 pb-1.5">
                  {menu.fileType === 'image' ? 'Menu photo' : 'Printed menu'}
                </h3>
              )}
              {menu.fileType === 'image' && (
                <a href={menu.fileUrl} target="_blank" rel="noopener noreferrer" className="block">
                  <img
                    src={menu.fileUrl}
                    alt={`${title} menu`}
                    className="w-full h-auto rounded-2xl border border-neutral-800 bg-neutral-900"
                    loading="lazy"
                  />
                </a>
              )}
              <a
                href={menu.fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-4 py-3 rounded-xl bg-neutral-900 border border-copper/60 hover:border-copper text-sm font-bold text-white"
              >
                {menu.fileType === 'image' ? <ExternalLink className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                {menu.fileType === 'image' ? 'Open full-size photo' : menu.fileType === 'pdf' ? 'Open the menu (PDF)' : 'Open the menu'}
              </a>
            </section>
          )}

          <p className="text-[11px] text-neutral-500 pt-2 pb-4">Menu and prices are set by the venue and may change.</p>
        </div>
      </div>
    </div>
  );
};
