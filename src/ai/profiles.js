// Дворы имеют те же ресурсы и цены, что и люди. Меняются только приоритеты.
// fear: 1 — колодки ради выработки, -1 — сады ради настроения; merc — охота нанимать, mercKind — любимый отряд; feast — щедрость на пиры.
export const PROFILES = [
  { name: 'Ратмир', domain: 'war', style: 'Завоеватель', desc: 'Держит большую дружину. Нападает на слабых соседей и охотится за столицами.',
    aggression: .95, trade: .28, loyalty: .32, strength: 1.2, tech: ['spears', 'drill', 'swords'], build: 'barracks', fear: 1, merc: .8, mercKind: 'militia', feast: .2 },
  { name: 'Мирена', domain: 'harvest', style: 'Хлебная княгиня', desc: 'Развивает хлебное дело, ищет друзей и делится запасами с союзниками.',
    aggression: .22, trade: .84, loyalty: .94, strength: .93, tech: ['plow', 'prayer', 'irrig'], build: 'mill', fear: -1, merc: .25, mercKind: 'archers', feast: 1 },
  { name: 'Остромир', domain: 'craft', style: 'Зодчий', desc: 'Укрепляет столицу и пограничье. К чужим стенам привозит осадные машины.',
    aggression: .55, trade: .54, loyalty: .59, strength: 1, tech: ['masonry', 'carts', 'fort'], build: 'quarry', fear: 0, merc: .5, mercKind: 'sappers', feast: .4 },
  { name: 'Тайра', domain: 'wisdom', style: 'Хранительница', desc: 'Первой строит академии, борется за святыни и собирает союз против лидера.',
    aggression: .38, trade: .62, loyalty: .8, strength: .96, tech: ['writing', 'prayer', 'school'], build: 'academy', fear: -1, merc: .4, mercKind: 'archers', feast: .7 },
  { name: 'Велена', domain: 'craft', style: 'Купчиха', desc: 'Опирается на рынки и договоры. Предпочитает выгодную сделку затяжной войне.',
    aggression: .28, trade: 1, loyalty: .62, strength: .9, tech: ['axes', 'coin', 'guilds'], build: 'market', fear: 0, merc: 1, mercKind: 'riders', feast: .6 },
  { name: 'Варг', domain: 'war', style: 'Степной хан', desc: 'Ставит конюшни и стремится первым захватить приграничные земли.',
    aggression: .81, trade: .42, loyalty: .39, strength: 1.1, tech: ['drill', 'shields', 'stirrup'], build: 'stable', fear: 1, merc: .6, mercKind: 'riders', feast: .3 },
];
export const profileOf = pl => PROFILES[pl.personality] ?? PROFILES[pl.id % PROFILES.length];
