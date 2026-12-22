export type WeaponKind = 'pistol' | 'shotgun' | 'grenade' | 'snowball' | 'sword' | 'boomerang' | 'hammer' | 'banana' | 'hook' | 'grapple' | 'glove' | 'laser'
  | 'meteor' | 'storm' | 'hole';

/** ammo: ennyi lövés után elfogy (a közelharci fegyverek és a bumeráng nem fogynak, csak lejárnak).
 *  Hógolyócsatában a hógolyó végtelen és nem jár le. */
/** weight: milyen gyakran jön ládából (alapból 1); minél erősebb egy fegyver, annál ritkább. */
export const WEAPONS: Record<WeaponKind, { name: string; cooldown: number; ammo: number; weight?: number }> = {
  pistol: { name: 'Pisztoly', cooldown: 0.25, ammo: 12 },
  shotgun: { name: 'Sörétes', cooldown: 0.9, ammo: 4, weight: 0.55 },
  grenade: { name: 'Gránát', cooldown: 1.0, ammo: 3, weight: 0.8 },
  snowball: { name: 'Hógolyó', cooldown: 0.3, ammo: 15 },
  sword: { name: 'Kard', cooldown: 0.45, ammo: Infinity },
  boomerang: { name: 'Bumeráng', cooldown: 0.25, ammo: Infinity },
  hammer: { name: 'Kalapács', cooldown: 0.9, ammo: Infinity, weight: 0.8 },
  banana: { name: 'Banánhéj', cooldown: 0.4, ammo: 3 },
  hook: { name: 'Csáklya', cooldown: 0.5, ammo: 4 },
  grapple: { name: 'Mászóhorog', cooldown: 0.5, ammo: 4 },
  glove: { name: 'Bokszkesztyű', cooldown: 0.5, ammo: Infinity },
  laser: { name: 'Lézer', cooldown: 0.6, ammo: 5, weight: 0.35 },
  // Különleges fegyverek: csak a helikopteres arany ládából (weight 0), egyszer lehet eldobni, és ahol földet ér, ott csap le
  meteor: { name: 'Armageddon', cooldown: 0.5, ammo: 1, weight: 0 },
  storm: { name: 'Villámvihar', cooldown: 0.5, ammo: 1, weight: 0 },
  hole: { name: 'Fekete lyuk', cooldown: 0.5, ammo: 1, weight: 0 },
};
/** A felvett fegyver ennyi idő után magától eltűnik. */
export const WEAPON_TIME = 15;

/** A ládából jövő (nem különleges) fegyverek. */
export const WEAPON_KINDS = (Object.keys(WEAPONS) as WeaponKind[]).filter((k) => WEAPONS[k].weight !== 0);
export type LegendKind = 'meteor' | 'storm' | 'hole';
export const LEGEND_KINDS: LegendKind[] = ['meteor', 'storm', 'hole'];
export const isLegend = (k: WeaponKind | null): k is LegendKind => (LEGEND_KINDS as (WeaponKind | null)[]).includes(k);

export function randomWeapon(except: WeaponKind | null): WeaponKind {
  const pool = WEAPON_KINDS.filter((k) => k !== except), w = (k: WeaponKind) => WEAPONS[k].weight ?? 1;
  let r = Math.random() * pool.reduce((a, k) => a + w(k), 0);
  for (const k of pool) if ((r -= w(k)) < 0) return k;
  return pool[pool.length - 1];
}

/** Ládából: fegyver, vagy (ugyanakkora eséllyel, mint egy-egy fegyver) buborékpajzs, ami mellett a fegyver megmarad. */
export type Item = WeaponKind | 'shield';
export function randomItem(except: WeaponKind | null): Item {
  return Math.random() * WEAPON_KINDS.length < 1 ? 'shield' : randomWeapon(except);
}
