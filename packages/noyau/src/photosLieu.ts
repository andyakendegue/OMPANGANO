/** Photos d'un lieu de l'annuaire, en plus de sa photo principale : intérieur, étal, produits, et vue à 360° (demande de Capp, 26 déc. 2026). */
export type TypePhotoLieu = 'photo' | 'pano360';
export interface PhotoLieu { id: string; type: TypePhotoLieu; /** Adresses signées, valables deux heures. */ url: string; apercu: string }
export const PHOTOS_LIEU_MAX: Record<TypePhotoLieu, number> = { photo: 10, pano360: 3 };
