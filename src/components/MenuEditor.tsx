import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ClipboardPaste, Eye, Loader2, Plus, Trash2, Upload, UtensilsCrossed, X } from 'lucide-react';
import { MenuItem, MenuSection, VenueMenu } from '../types.ts';
import { cleanMenu, menuHasContent, newItemId, newSectionId, parseMenuImport, uploadMenuFile } from '../services/menuService.ts';
import { VenueMenuSheet, menuButtonLabel } from './VenueMenuSheet.tsx';

const input =
  'w-full min-w-0 px-3 py-2.5 bg-neutral-950 border border-neutral-800 rounded-xl text-sm sm:text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-copper';
const label = 'text-xs font-semibold text-neutral-300';
const smallBtn =
  'shrink-0 p-2 rounded-lg bg-neutral-900 border border-neutral-800 text-neutral-400 hover:text-white hover:border-neutral-600 disabled:opacity-30 cursor-pointer disabled:cursor-default';

const emptyMenu = (): VenueMenu => ({ sections: [] });

interface MenuEditorProps {
  barId: string;
  barName: string;
  menu?: VenueMenu;
  /** Saves the menu (null removes it). Resolve when saved; throw to show an error. */
  onSave: (menu: VenueMenu | null) => Promise<void> | void;
}

/** Owner/admin editor for a venue's full menu: sections, items, paste-in import, and a photo/PDF. */
export const MenuEditor: React.FC<MenuEditorProps> = ({ barId, barName, menu, onSave }) => {
  const [draft, setDraft] = useState<VenueMenu>(() => structuredClone(menu || emptyMenu()));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<'save' | 'upload' | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importMode, setImportMode] = useState<'replace' | 'add'>('replace');
  const [preview, setPreview] = useState(false);
  const [linkDraft, setLinkDraft] = useState('');

  // A different bar was picked, or the saved menu changed elsewhere: reload unless there are unsaved edits.
  useEffect(() => {
    if (!dirty) setDraft(structuredClone(menu || emptyMenu()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [barId, JSON.stringify(menu || null)]);
  useEffect(() => setDirty(false), [barId]);

  const update = (fn: (m: VenueMenu) => VenueMenu) => {
    setDraft((m) => fn(structuredClone(m)));
    setDirty(true);
    setMessage(null);
  };
  const setSection = (sid: string, fn: (s: MenuSection) => MenuSection) =>
    update((m) => ({ ...m, sections: m.sections.map((s) => (s.id === sid ? fn(s) : s)) }));
  const setItem = (sid: string, iid: string, patch: Partial<MenuItem>) =>
    setSection(sid, (s) => ({ ...s, items: s.items.map((i) => (i.id === iid ? { ...i, ...patch } : i)) }));
  const move = <T,>(list: T[], idx: number, dir: -1 | 1) => {
    const next = [...list];
    const j = idx + dir;
    if (j < 0 || j >= next.length) return next;
    [next[idx], next[j]] = [next[j], next[idx]];
    return next;
  };

  const addSection = () =>
    update((m) => ({ ...m, sections: [...m.sections, { id: newSectionId(), title: '', items: [{ id: newItemId(), name: '' }] }] }));

  const runImport = () => {
    try {
      const sections = parseMenuImport(importText);
      const count = sections.reduce((n, s) => n + s.items.length, 0);
      update((m) => ({ ...m, sections: importMode === 'replace' ? sections : [...m.sections, ...sections] }));
      setImportOpen(false);
      setImportText('');
      setMessage({ ok: true, text: `Imported ${count} items in ${sections.length} section${sections.length > 1 ? 's' : ''}. Check them, then tap Save menu.` });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'That could not be read.' });
    }
  };

  const handleFile = async (file?: File) => {
    if (!file) return;
    setBusy('upload');
    setMessage(null);
    try {
      const { url, type } = await uploadMenuFile(barId, file);
      update((m) => ({ ...m, fileUrl: url, fileType: type }));
      setMessage({ ok: true, text: 'Uploaded. Tap Save menu to put it on your page.' });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'Upload failed.' });
    } finally {
      setBusy(null);
    }
  };

  const useLink = () => {
    const url = linkDraft.trim();
    if (!/^https:\/\/\S+$/i.test(url)) {
      setMessage({ ok: false, text: 'Paste a full link that starts with https://' });
      return;
    }
    update((m) => ({ ...m, fileUrl: url, fileType: /\.pdf($|\?)/i.test(url) ? 'pdf' : 'link' }));
    setLinkDraft('');
  };

  const save = async (remove = false) => {
    const cleaned = remove ? null : cleanMenu(draft);
    const value = cleaned && menuHasContent(cleaned) ? cleaned : null;
    if (!remove && !value) {
      setMessage({ ok: false, text: 'Add at least one item with a name, or a menu photo or PDF, before saving.' });
      return;
    }
    setBusy('save');
    try {
      await onSave(value);
      setDraft(value ? structuredClone(value) : emptyMenu());
      setDirty(false);
      setMessage({ ok: true, text: value ? 'Menu saved. It is live on your Bar Tap page.' : 'Menu removed. The menu button is hidden.' });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'Could not save the menu.' });
    } finally {
      setBusy(null);
    }
  };

  const itemCount = draft.sections.reduce((n, s) => n + s.items.filter((i) => i.name.trim()).length, 0);
  const previewMenu = cleanMenu(draft);

  return (
    <div className="space-y-4 min-w-0" data-testid="menu-editor">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold text-white flex items-center gap-2 min-w-0">
          <UtensilsCrossed className="w-4 h-4 text-copper shrink-0" />
          <span className="truncate">Full menu</span>
        </h3>
        <span className="text-[11px] text-neutral-500">{itemCount} items{dirty ? ' · unsaved changes' : ''}</span>
      </div>
      <p className="text-[11px] text-neutral-500">
        Guests see a “{menuButtonLabel(previewMenu)}” button on your page. It only shows once the menu has an item or a photo/PDF.
      </p>

      {/* Button + heading */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1 min-w-0">
          <label className={label} htmlFor="menu-button-label">Button text</label>
          <input id="menu-button-label" maxLength={40} value={draft.buttonLabel || ''} onChange={(e) => update((m) => ({ ...m, buttonLabel: e.target.value }))} className={input} placeholder="e.g. Rustic Grub Full Menu" />
        </div>
        <div className="space-y-1 min-w-0">
          <label className={label} htmlFor="menu-title">Menu heading</label>
          <input id="menu-title" maxLength={80} value={draft.title || ''} onChange={(e) => update((m) => ({ ...m, title: e.target.value }))} className={input} placeholder={`e.g. Rustic Grub (default: ${barName})`} />
        </div>
        <div className="space-y-1 min-w-0 sm:col-span-2">
          <label className={label} htmlFor="menu-note">Note under the heading (optional)</label>
          <input id="menu-note" maxLength={200} value={draft.note || ''} onChange={(e) => update((m) => ({ ...m, note: e.target.value }))} className={input} placeholder="e.g. Kitchen open until 10 PM" />
        </div>
      </div>

      {/* Paste-in import */}
      <div className="p-3 rounded-2xl bg-neutral-950 border border-neutral-800 space-y-2">
        <button type="button" onClick={() => setImportOpen((v) => !v)} className="text-xs font-bold text-copper flex items-center gap-1.5 cursor-pointer">
          <ClipboardPaste className="w-4 h-4" /> {importOpen ? 'Close paste-in' : 'Paste in a whole menu (text or JSON)'}
        </button>
        {importOpen && (
          <div className="space-y-2">
            <p className="text-[11px] text-neutral-400 leading-relaxed">
              One item per line as <span className="font-mono text-neutral-200">Name | Description | Price</span>. Start a section with{' '}
              <span className="font-mono text-neutral-200"># Section name</span>. Menu JSON files work too.
            </p>
            <textarea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              rows={8}
              className={`${input} font-mono`}
              placeholder={'# Burgers\nHouse Burger | Lettuce, tomato, onion | $12\n# Sides\nFries | | $4'}
            />
            <div className="flex flex-wrap items-center gap-2">
              <select value={importMode} onChange={(e) => setImportMode(e.target.value as 'replace' | 'add')} className={`${input} w-auto`}>
                <option value="replace">Replace the menu below</option>
                <option value="add">Add to the menu below</option>
              </select>
              <button type="button" onClick={runImport} className="px-3 py-2 rounded-xl bg-copper hover:bg-tan text-ink font-bold text-xs cursor-pointer">
                Import
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Sections */}
      <div className="space-y-3">
        {draft.sections.map((s, si) => (
          <div key={s.id} className="p-3 rounded-2xl bg-neutral-950 border border-neutral-800 space-y-2 min-w-0">
            <div className="flex items-center gap-1.5">
              <input
                value={s.title}
                onChange={(e) => setSection(s.id, (x) => ({ ...x, title: e.target.value }))}
                className={`${input} font-bold`}
                placeholder="Section name, e.g. Burgers"
                aria-label="Section name"
              />
              <button type="button" className={smallBtn} disabled={si === 0} onClick={() => update((m) => ({ ...m, sections: move(m.sections, si, -1) }))} aria-label="Move section up">
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button type="button" className={smallBtn} disabled={si === draft.sections.length - 1} onClick={() => update((m) => ({ ...m, sections: move(m.sections, si, 1) }))} aria-label="Move section down">
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                className={`${smallBtn} hover:text-red-400`}
                onClick={() => {
                  if (s.items.some((i) => i.name.trim()) && !window.confirm(`Delete the "${s.title || 'untitled'}" section and its items?`)) return;
                  update((m) => ({ ...m, sections: m.sections.filter((x) => x.id !== s.id) }));
                }}
                aria-label="Delete section"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <ul className="space-y-2">
              {s.items.map((it, ii) => (
                <li key={it.id} className="p-2 rounded-xl bg-neutral-900/60 border border-neutral-800 space-y-1.5 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <input value={it.name} onChange={(e) => setItem(s.id, it.id, { name: e.target.value })} className={input} placeholder="Item name" aria-label="Item name" />
                    <input value={it.price || ''} onChange={(e) => setItem(s.id, it.id, { price: e.target.value })} className={`${input} !w-24 shrink-0`} placeholder="$0" aria-label="Price" />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input value={it.description || ''} onChange={(e) => setItem(s.id, it.id, { description: e.target.value })} className={input} placeholder="Description (optional)" aria-label="Description" />
                    <button type="button" className={smallBtn} disabled={ii === 0} onClick={() => setSection(s.id, (x) => ({ ...x, items: move(x.items, ii, -1) }))} aria-label="Move item up">
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" className={`${smallBtn} hover:text-red-400`} onClick={() => setSection(s.id, (x) => ({ ...x, items: x.items.filter((y) => y.id !== it.id) }))} aria-label="Delete item">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => setSection(s.id, (x) => ({ ...x, items: [...x.items, { id: newItemId(), name: '' }] }))}
              className="text-xs font-bold text-copper flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add item
            </button>
          </div>
        ))}
        <button type="button" onClick={addSection} className="w-full py-2.5 rounded-xl border border-dashed border-neutral-700 hover:border-copper text-xs font-bold text-neutral-300 flex items-center justify-center gap-1.5 cursor-pointer">
          <Plus className="w-4 h-4" /> Add section
        </button>
      </div>

      {/* Photo / PDF */}
      <div className="p-3 rounded-2xl bg-neutral-950 border border-neutral-800 space-y-2 min-w-0">
        <div className={label}>Menu photo or PDF (optional)</div>
        {draft.fileUrl ? (
          <div className="flex items-center justify-between gap-2 min-w-0">
            <a href={draft.fileUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-tan underline truncate min-w-0">
              {draft.fileType === 'image' ? 'Menu photo' : draft.fileType === 'pdf' ? 'Menu PDF' : 'Menu link'} (open)
            </a>
            <button type="button" onClick={() => update((m) => ({ ...m, fileUrl: undefined, fileType: undefined }))} className="shrink-0 text-xs font-semibold text-neutral-400 hover:text-red-400 cursor-pointer">
              Remove
            </button>
          </div>
        ) : (
          <p className="text-[11px] text-neutral-500">Upload a photo or PDF of the printed menu (under 10 MB), or paste a link to one.</p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <label className="px-3 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-200 font-semibold text-xs flex items-center gap-1.5 cursor-pointer">
            {busy === 'upload' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            {busy === 'upload' ? 'Uploading…' : 'Upload photo or PDF'}
            <input type="file" accept="image/*,application/pdf" className="hidden" disabled={!!busy} onChange={(e) => { handleFile(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
        </div>
        <div className="flex items-center gap-1.5">
          <input value={linkDraft} onChange={(e) => setLinkDraft(e.target.value)} className={input} placeholder="or paste a link: https://…" aria-label="Menu link" />
          <button type="button" onClick={useLink} className="shrink-0 px-3 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-200 font-semibold text-xs cursor-pointer">
            Use link
          </button>
        </div>
      </div>

      {message && (
        <p className={`text-xs ${message.ok ? 'text-emerald-400' : 'text-red-400'}`} role="status">
          {message.text}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => save(false)} disabled={!!busy} className="px-4 py-2.5 rounded-xl bg-copper hover:bg-tan text-ink font-black text-xs flex items-center gap-1.5 disabled:opacity-60 cursor-pointer">
          {busy === 'save' && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Save menu
        </button>
        <button type="button" onClick={() => setPreview(true)} disabled={!menuHasContent(previewMenu)} className="px-4 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-200 font-semibold text-xs flex items-center gap-1.5 disabled:opacity-40 cursor-pointer">
          <Eye className="w-3.5 h-3.5" /> Preview
        </button>
        {menuHasContent(menu) && (
          <button
            type="button"
            onClick={() => window.confirm('Remove the whole menu from your page?') && save(true)}
            disabled={!!busy}
            className="px-4 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-400 hover:text-red-400 font-semibold text-xs cursor-pointer"
          >
            Remove menu
          </button>
        )}
      </div>

      {preview && <VenueMenuSheet menu={previewMenu} venueName={barName} onClose={() => setPreview(false)} />}
    </div>
  );
};

export default MenuEditor;
