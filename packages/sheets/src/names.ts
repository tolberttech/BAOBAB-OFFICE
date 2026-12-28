import { colIndex } from './model.ts';
/** What Excel allows as the name of a range: a word that cannot be mistaken for a place on the sheet. */
export const validName = (n: string): boolean => /^[\p{L}_\\][\p{L}\p{N}_.]{0,254}$/u.test(n) && !/^(?:true|false|r|c|r\d+c?\d*|c\d+)$/i.test(n) && !(/^[A-Za-z]{1,3}\d+$/.test(n) && colIndex(n.replace(/\d+$/, '')) < 16_384);
