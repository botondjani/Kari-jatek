export type WeaponKind = 'pistol' | 'shotgun' | 'grenade' | 'snowball' | 'sword' | 'boomerang' | 'hammer' | 'banana' | 'hook' | 'glove';

/** ammo: ennyi lövés után elfogy (a közelharci fegyverek és a bumeráng nem fogynak, csak lejárnak).
 *  Hógolyócsatában a hógolyó végtelen és nem jár le. */
export const WEAPONS: Record<WeaponKind, { name: string; cooldown: number; ammo: number }> = {
  pistol: { name: 'Pisztoly', cooldown: 0.25, ammo: 12 },
  shotgun: { name: 'Sörétes', cooldown: 0.9, ammo: 4 },
  grenade: { name: 'Gránát', cooldown: 1.0, ammo: 3 },
  snowball: { name: 'Hógolyó', cooldown: 0.3, ammo: 15 },
  sword: { name: 'Kard', cooldown: 0.45, ammo: Infinity },
  boomerang: { name: 'Bumeráng', cooldown: 0.25, ammo: Infinity },
  hammer: { name: 'Kalapács', cooldown: 0.9, ammo: Infinity },
  banana: { name: 'Banánhéj', cooldown: 0.4, ammo: 3 },
  hook: { name: 'Csáklya', cooldown: 0.5, ammo: 4 },
  glove: { name: 'Bokszkesztyű', cooldown: 0.5, ammo: Infinity },
};
/** A felvett fegyver ennyi idő után magától eltűnik. */
export const WEAPON_TIME = 15;

export const WEAPON_KINDS = Object.keys(WEAPONS) as WeaponKind[];

export function randomWeapon(except: WeaponKind | null): WeaponKind {
  // TODO: a banán, a csáklya és a kesztyű még nincs bekötve a játékba, addig nem jön ládából
  const pool = WEAPON_KINDS.filter((k) => k !== except && k !== 'banana' && k !== 'hook' && k !== 'glove');
  return pool[Math.floor(Math.random() * pool.length)];
}

/** Ládából: fegyver, vagy (ugyanakkora eséllyel, mint egy-egy fegyver) buborékpajzs, ami mellett a fegyver megmarad. */
export type Item = WeaponKind | 'shield';
export function randomItem(except: WeaponKind | null): Item {
  return Math.random() * (WEAPON_KINDS.length) < 1 ? 'shield' : randomWeapon(except);
}
