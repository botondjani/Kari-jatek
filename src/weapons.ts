export type WeaponKind = 'pistol' | 'shotgun' | 'grenade' | 'snowball' | 'sword';

export const WEAPONS: Record<WeaponKind, { name: string; cooldown: number }> = {
  pistol: { name: 'Pisztoly', cooldown: 0.28 },
  shotgun: { name: 'Sörétes', cooldown: 0.9 },
  grenade: { name: 'Gránát', cooldown: 1.0 },
  snowball: { name: 'Hógolyó', cooldown: 0.3 },
  sword: { name: 'Kard', cooldown: 0.45 },
};

export const WEAPON_KINDS = Object.keys(WEAPONS) as WeaponKind[];

export function randomWeapon(except: WeaponKind | null): WeaponKind {
  const pool = WEAPON_KINDS.filter((k) => k !== except);
  return pool[Math.floor(Math.random() * pool.length)];
}
