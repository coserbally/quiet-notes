export type Asset = { key: string; type: string; thumb?: string };
export type Note = {
  id: string;
  date: string;
  body: string;
  place: string;
  mood?: string;
  opensOn?: string;
  link: string;
  category: string;
  tags: string;
  media: Asset[];
  visibility: 'public' | 'private' | 'invited';
  comments: boolean;
  source?: string;
  version?: string;
};
export type Day = { day: string; count: number; photos: number };
export const pad = (n: number) => String(n).padStart(2, '0');
export function dayOf(date: string | Date) {
  return new Date(+new Date(date) + 28800000).toISOString().slice(0, 10);
}
export const monthDays = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();
export const mediaKinds = (note: Note) => [
  ...new Set([
    ...note.media.map((m) => m.type.split('/')[0]),
    ...(note.body ? ['text'] : []),
    ...(note.link ? ['link'] : []),
    ...(note.place ? ['place'] : []),
  ]),
];
