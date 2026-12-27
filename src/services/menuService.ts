import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { deleteField, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, storage } from '../firebase.ts';
import type { MenuItem, MenuSection, VenueMenu } from '../types.ts';

const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
export const newSectionId = () => newId('sec');
export const newItemId = () => newId('item');

/** True when a menu has anything to show (items, or a photo/PDF/link). */
export function menuHasContent(menu?: VenueMenu | null): menu is VenueMenu {
  if (!menu) return false;
  if (menu.fileUrl) return true;
  return (menu.sections || []).some((s) => (s.items || []).some((i) => i.name?.trim()));
}

/** Drops empty items and sections and trims text before saving. */
export function cleanMenu(menu: VenueMenu): VenueMenu {
  const t = (v?: string, max = 500) => (v || '').trim().slice(0, max) || undefined;
  const sections: MenuSection[] = (menu.sections || [])
    .map((s) => ({
      id: s.id || newSectionId(),
      title: (s.title || '').trim().slice(0, 80) || 'Menu',
      note: t(s.note, 200),
      items: (s.items || [])
        .filter((i) => i.name?.trim())
        .slice(0, 150)
        .map((i) => ({ id: i.id || newItemId(), name: i.name.trim().slice(0, 120), description: t(i.description), price: t(i.price, 40) })),
    }))
    .filter((s) => s.items.length > 0)
    .slice(0, 40);
  return {
    buttonLabel: t(menu.buttonLabel, 40),
    title: t(menu.title, 80),
    note: t(menu.note, 200),
    sections,
    fileUrl: t(menu.fileUrl, 2000),
    fileType: menu.fileUrl ? menu.fileType || 'link' : undefined,
  };
}

const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

/** Reads a menu from JSON: { sections: [{ title, items: [{ name, description, price }] }] } or just the sections list. */
function parseJsonMenu(raw: string): MenuSection[] {
  const data = JSON.parse(raw) as unknown;
  const list = Array.isArray(data) ? data : (data as { sections?: unknown })?.sections;
  if (!Array.isArray(list)) throw new Error('The JSON needs a "sections" list.');
  return list.map((s) => {
    const sec = s as Record<string, unknown>;
    const items = Array.isArray(sec.items) ? sec.items : [];
    return {
      id: newSectionId(),
      title: str(sec.title || sec.name) || 'Menu',
      note: str(sec.note) || undefined,
      items: items.map((i) => {
        const it = i as Record<string, unknown>;
        return { id: newItemId(), name: str(it.name || it.title), description: str(it.description) || undefined, price: str(it.price) || undefined };
      }),
    };
  });
}

/**
 * Reads pasted menu text. A line starting with # is a section; every other line is an item:
 *   # Burgers
 *   Classic Smash | Two patties, American cheese | $12
 * A line with no | ending in a price ("Fries $4") also works.
 */
function parseTextMenu(raw: string): MenuSection[] {
  const sections: MenuSection[] = [];
  let current: MenuSection | null = null;
  for (const line of raw.split(/\r?\n/)) {
    const text = line.trim();
    if (!text) continue;
    if (text.startsWith('#')) {
      current = { id: newSectionId(), title: text.replace(/^#+\s*/, '') || 'Menu', items: [] };
      sections.push(current);
      continue;
    }
    if (!current) {
      current = { id: newSectionId(), title: 'Menu', items: [] };
      sections.push(current);
    }
    let item: MenuItem;
    if (text.includes('|')) {
      const [name, description, price] = text.split('|').map((p) => p.trim());
      item = { id: newItemId(), name, description: description || undefined, price: price || undefined };
    } else {
      const m = /^(.*?)[\s.\-–]+(\$\s?\d[\d.,/ $]*)$/.exec(text);
      item = m ? { id: newItemId(), name: m[1].trim(), price: m[2].trim() } : { id: newItemId(), name: text };
    }
    if (item.name) current.items.push(item);
  }
  return sections;
}

/** Pasted JSON or plain text -> menu sections. Throws a readable error when nothing usable is found. */
export function parseMenuImport(raw: string): MenuSection[] {
  const text = raw.trim();
  if (!text) throw new Error('Paste the menu first.');
  const sections = text.startsWith('{') || text.startsWith('[') ? parseJsonMenu(text) : parseTextMenu(text);
  const usable = sections.filter((s) => s.items.some((i) => i.name.trim()));
  if (!usable.length) throw new Error('No menu items were found in what you pasted.');
  return usable;
}

/** Uploads a menu photo or PDF to Storage (menus/{barId}/...) and returns its link. */
export async function uploadMenuFile(barId: string, file: File): Promise<{ url: string; type: 'image' | 'pdf' }> {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  const isImage = file.type.startsWith('image/');
  if (!isPdf && !isImage) throw new Error('Choose a photo or a PDF of the menu.');
  if (file.size >= 10 * 1024 * 1024) throw new Error('That file is over 10 MB. Try a smaller photo or PDF.');
  const ext = isPdf ? 'pdf' : (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const ref = storageRef(storage, `menus/${barId}/${Date.now()}.${ext}`);
  const uploaded = await Promise.race([
    uploadBytes(ref, file, { contentType: isPdf ? 'application/pdf' : file.type }),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Upload timed out. Firebase Storage may not be turned on yet; you can paste a link to the menu instead.')), 20000)
    ),
  ]);
  return { url: await getDownloadURL(uploaded.ref), type: isPdf ? 'pdf' : 'image' };
}

/** Admin save: writes only the menu field of a bar (null removes it). */
export function saveBarMenu(uid: string, barId: string, menu: VenueMenu | null) {
  return updateDoc(doc(db, 'bars', barId), {
    menu: menu ? cleanMenu(menu) : deleteField(),
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  });
}
