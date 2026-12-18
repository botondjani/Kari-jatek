export type WeaponKind = 'pistol' | 'shotgun' | 'grenade' | 'snowball' | 'sword';

/** ammo: ennyi lövés után elfogy (a kard és a hógolyó nem fogy). A hógolyó nem is jár le (hógolyócsatában mindenkinél az van). */
export const WEAPONS: Record<WeaponKind, { name: string; cooldown: number; ammo: number }> = {
  pistol: { name: 'Pisztoly', cooldown: 0.28, ammo: 10 },
  shotgun: { name: 'Sörétes', cooldown: 0.9, ammo: 4 },
  grenade: { name: 'Gránát', cooldown: 1.0, ammo: 3 },
  snowball: { name: 'Hógolyó', cooldown: 0.3, ammo: Infinity },
  sword: { name: 'Kard', cooldown: 0.55, ammo: Infinity },
};
/** A felvett fegyver ennyi idő után magától eltűnik (a hógolyó kivételével). */
export const WEAPON_TIME = 15;

export const WEAPON_KINDS = Object.keys(WEAPONS) as WeaponKind[];

export function randomWeapon(except: WeaponKind | null): WeaponKind {
  const pool = WEAPON_KINDS.filter((k) => k !== except);
  return pool[Math.floor(Math.random() * pool.length)];
}
