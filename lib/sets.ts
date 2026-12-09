// The product-shot set library: empty, properly built sets a jewellery stylist would use.
// Each set lists the pieces it suits (a ring holder is never offered for a necklace).
// The app holds the same list (SETLIB in public/app.html); the option audit checks they match.
// Photos: until real set photos exist (npm run sets:generate), the app shows labelled dummy art and
// the server describes the set in words, so the image model still builds it properly.
import { SET_CHOICES, STYLES } from "./modelBuilder";

export type LibSet = { id: string; name: string; style: string; suits: string[] } & { [K in keyof typeof SET_CHOICES]: string };

const ROWS: [string, string, string, string[], ...string[]][] = [
  ["ls01", "Royal maroon bust", "heritage", ["necklace", "pendant"], "Velvet", "Deep maroon", "Neck bust", "Fabric drape", "Arch", "Golden hour", "Front, eye level"],
  ["ls02", "Ivory bridal bust", "bridal", ["necklace", "pendant"], "Silk", "Ivory", "Neck bust", "Fresh flowers", "Soft gradient", "Soft daylight", "Front, eye level"],
  ["ls03", "Noir velvet bust", "editorial", ["necklace", "pendant"], "Velvet", "Black", "Neck bust", "No props", "Seamless", "Dramatic spotlight", "Front, eye level"],
  ["ls04", "Emerald festive bust", "festive", ["necklace", "pendant"], "Velvet", "Emerald", "Neck bust", "Diyas and marigold", "Textured plaster wall", "Golden hour", "Front, eye level"],
  ["ls05", "Linen everyday bust", "everyday", ["necklace", "pendant"], "Linen", "Beige", "Neck bust", "Dried flowers and leaves", "Window light with shadows", "Soft daylight", "Front, eye level"],
  ["ls06", "Champagne earring stand", "bridal", ["earring"], "Silk", "Champagne gold", "Earring stand", "Pearls and shells", "Soft gradient", "Soft daylight", "Front, eye level"],
  ["ls07", "Marble earring bar", "minimal", ["earring"], "Marble", "Ivory", "Earring stand", "No props", "Seamless", "Studio softbox", "Front, eye level"],
  ["ls08", "Maroon earring stand", "heritage", ["earring"], "Velvet", "Deep maroon", "Earring stand", "Fabric drape", "Arch", "Golden hour", "Front, eye level"],
  ["ls09", "Black mirror earring stand", "editorial", ["earring"], "Acrylic mirror", "Black", "Earring stand", "No props", "Soft gradient", "Dramatic spotlight", "Front, eye level"],
  ["ls10", "Velvet ring cone", "heritage", ["ring"], "Velvet", "Deep maroon", "Ring holder", "Fabric drape", "Soft gradient", "Golden hour", "45 degrees from above"],
  ["ls11", "Blush petals ring holder", "bridal", ["ring"], "Silk", "Blush", "Ring holder", "Fresh flowers", "Soft gradient", "Soft daylight", "45 degrees from above"],
  ["ls12", "Raw stone ring slot", "minimal", ["ring"], "Raw stone", "Grey", "Ring holder", "Stones and pebbles", "Window light with shadows", "Window shadow", "Front, eye level"],
  ["ls13", "Black mirror ring stand", "editorial", ["ring"], "Acrylic mirror", "Black", "Ring holder", "No props", "Seamless", "Dramatic spotlight", "Front, eye level"],
  ["ls14", "Royal blue bangle stand", "festive", ["bangle", "bracelet"], "Velvet", "Royal blue", "Bangle stand", "Diyas and marigold", "Textured plaster wall", "Golden hour", "Front, eye level"],
  ["ls15", "Ivory bridal bangle stand", "bridal", ["bangle", "bracelet"], "Silk", "Ivory", "Bangle stand", "Fresh flowers", "Soft gradient", "Soft daylight", "Front, eye level"],
  ["ls16", "Travertine pedestal", "minimal", ["bracelet", "bangle", "watch", "ring", "pendant"], "Raw stone", "Beige", "Stone pedestal", "No props", "Window light with shadows", "Window shadow", "Front, eye level"],
  ["ls17", "Navy leather watch pillow", "editorial", ["watch", "bracelet"], "Leather", "Navy", "Watch pillow", "No props", "Seamless", "Studio softbox", "45 degrees from above"],
  ["ls18", "Walnut watch pillow", "everyday", ["watch", "bracelet"], "Polished wood", "Beige", "Watch pillow", "Dried flowers and leaves", "Window light with shadows", "Soft daylight", "45 degrees from above"],
  ["ls19", "Maroon bridal box", "bridal", ["necklace", "earring", "ring", "pendant", "bangle"], "Velvet", "Deep maroon", "Jewellery box", "Fresh flowers", "Soft gradient", "Golden hour", "45 degrees from above"],
  ["ls20", "Festive brass thaal", "festive", ["necklace", "earring", "ring", "pendant", "bangle", "bracelet"], "Polished wood", "Champagne gold", "Tray", "Diyas and marigold", "Textured plaster wall", "Golden hour", "Top down"],
  ["ls21", "Ivory linen flat lay", "everyday", ["necklace", "earring", "ring", "bracelet", "bangle", "pendant", "watch"], "Linen", "Ivory", "Flat lay", "Dried flowers and leaves", "Seamless", "Soft daylight", "Top down"],
  ["ls22", "Sand and shells flat lay", "everyday", ["necklace", "earring", "ring", "bracelet", "bangle", "pendant", "watch"], "Sand", "Beige", "Flat lay", "Pearls and shells", "Seamless", "Golden hour", "Top down"],
  ["ls23", "White marble slab", "minimal", ["necklace", "earring", "ring", "bracelet", "bangle", "pendant", "watch"], "Marble", "Ivory", "Flat lay", "No props", "Seamless", "Studio softbox", "Top down"],
  ["ls24", "Blush terrazzo pedestal", "editorial", ["necklace", "earring", "ring", "bracelet", "bangle", "pendant", "watch"], "Terrazzo", "Blush", "Stone pedestal", "No props", "Soft gradient", "Studio softbox", "Front, eye level"],
  ["ls25", "Gift box and ribbon", "everyday", ["ring", "earring", "pendant", "bracelet", "watch"], "Silk", "Blush", "Jewellery box", "Gift box and ribbon", "Soft gradient", "Soft daylight", "45 degrees from above"],
];

export const SET_LIBRARY: LibSet[] = ROWS.map(([id, name, style, suits, ...v]) => ({
  id, name, style, suits, ...Object.fromEntries((["surface", "surfaceColour", "display", "props", "backdrop", "light", "angle"] as const).map((k, i) => [k, v[i]])),
}) as LibSet);

export const libSet = (id: unknown) => SET_LIBRARY.find((s) => s.id === id) || null;

/** The set in words, for when there is no set photo yet. */
export function libSetLook(s: LibSet): string {
  return `${STYLES[s.style].label} product set: ${s.surfaceColour.toLowerCase()} ${s.surface.toLowerCase()} surface; ${s.display.toLowerCase()} as the display; ${s.props === "No props" ? "no props" : s.props.toLowerCase() + " kept small and to the sides"}; ${s.backdrop.toLowerCase()} backdrop; ${s.light.toLowerCase()}; camera ${s.angle.toLowerCase()}`;
}
