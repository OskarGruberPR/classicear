import {z} from 'zod';

const text = (length:number) => z.string().trim().max(length).optional();
export const workFields = z.object({
  piece:text(500), composer:text(300), era:text(100), pieceType:text(100)
});
export type WorkInfo = z.infer<typeof workFields>;
export const importFields = workFields.omit({pieceType:true}).extend({piece_type:text(100)});

// A file that supplies only a year must preserve previously reviewed details.
export function importedInfo(row:z.infer<typeof importFields>):WorkInfo {
  const {piece,composer,era,piece_type:pieceType}=row;
  return Object.fromEntries(Object.entries({piece,composer,era,pieceType}).filter(([,v])=>v));
}
