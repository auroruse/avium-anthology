// Words as a search compares them (Kirin, 9 December 2026: "Make searches ignore diacritics"): no case, no accents, and the
// letters that carry their mark inside them written out (ø as o, æ as ae, ß as ss), so "korihama" finds Kōrihama and
// "nurbrecht" Nürbrecht.
const WHOLE = { ø: 'o', æ: 'ae', œ: 'oe', ß: 'ss', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i', ħ: 'h', ŧ: 't' };
export const plain = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[øæœßłđðþıħŧ]/g, (c) => WHOLE[c]);
