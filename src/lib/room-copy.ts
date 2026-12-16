// The deployed collection API stores a single note. Keep old notes readable
// and round-trip optional translations in that same versioned field.
const prefix = 'room-i18n:v1:';
export function readCopy(item: {name: string; note: string}) {
  if (item.note.startsWith(prefix)) {
    try {
      const [note, nameEn, noteEn] = JSON.parse(item.note.slice(prefix.length));
      if ([note, nameEn, noteEn].every(v => typeof v === 'string'))
        return { name: item.name, note: String(note), nameEn: String(nameEn), noteEn: String(noteEn) };
    } catch {}
  }
  return { name: item.name, note: item.note, nameEn: '', noteEn: '' };
}
export function saveCopy(note: string, nameEn: string, noteEn: string) {
  return nameEn || noteEn || note.startsWith(prefix)
    ? prefix + JSON.stringify([note, nameEn, noteEn]) : note;
}
