// Все числа игры. Время — секунды, производство — в секунду. Русские названия — для интерфейса.
export const TPS = 5; // тиков в секунду; экономика раз в 5 тиков
export const RES = ['gold', 'food', 'wood', 'stone', 'iron', 'weap', 'faith', 'know', 'mana', 'grain', 'flour'];
export const RN = { gold: 'Золото', food: 'Еда', wood: 'Дерево', stone: 'Камень', iron: 'Железо', weap: 'Оружие', faith: 'Вера', know: 'Знания', mana: 'Мана', grain: 'Зерно', flour: 'Мука' };
export const RG = { gold: 'золота', food: 'еды', wood: 'дерева', stone: 'камня', iron: 'железа', weap: 'оружия', faith: 'веры', know: 'знаний', mana: 'маны', grain: 'зерна', flour: 'муки' };
/** С какой эпохи ресурс показывается в верхней полосе. */
export const RES_ERA = { gold: 1, food: 1, wood: 1, stone: 1, iron: 1, weap: 1, faith: 1, know: 1, mana: 4, grain: 99, flour: 99 };

export const START = { provs: 3, pop: 14, pop1: 6, army: { spear: 8, sword: 2 }, res: { gold: 190, food: 330, wood: 235, stone: 100, iron: 0, weap: 10, faith: 20, know: 0, mana: 0, grain: 0, flour: 0 } };
export const ECON = { tax: [.018, .03, .045], taxGrow: [1.2, 1, .75], taxMood: [8, 0, -10], food: .1, growBase: .05, growPop: .01, growMax: .3, starve: .005,
  store: 600, storeLv: 120, storeHouse: 1000, spread: .3, drift: .02, overflow: 0, markets: 4, taxBig: .01, farStep: .04, farFree: 3, farMax: .4, bigFrom: 12, bigStep: .02 };
export const PORTIONS = [{ n: 'Скудный', k: .65, mood: -14, growth: .65 }, { n: 'Обычный', k: 1, mood: 0, growth: 1 }, { n: 'Щедрый', k: 1.4, mood: 12, growth: 1.35 }];
export const MARKET = { wood: .5, stone: .6, food: .3, iron: 1.2, weap: 2.5, faith: 3, know: 4 };
export const TAXN = ['Низкие', 'Обычные', 'Высокие'], DRAFTN = ['Не набирать', 'Обычный', 'Военный'], DRAFTK = [0, .22, .38];

export const JOBS = [0, 3, 5, 7], LVOUT = [0, 1, 1.2, 1.4], LVCOST = [0, 1, 2.5, 5], LVTIME = [0, 1, 1.5, 2], UPKEEP = .02;
// out — выпуск одного рабочего; g — группа для ролей; site — подсказка о месте (проверка в rules.js)
export const BLD = {
  farm: { n: 'Ферма', g: 'food', cost: { wood: 30 }, t: 15, out: { food: .5, grain: .18 }, site: 'Луг, степь или болото. Река рядом +25%, соседняя ферма +8%' },
  mill: { n: 'Мельница', g: 'food', cost: { wood: 45, stone: 15 }, t: 18, in: { grain: .25 }, out: { flour: .3 }, site: 'Перемалывает зерно ферм. У реки или на холме +25%' },
  bakery: { n: 'Пекарня', g: 'food', cost: { wood: 45, stone: 25 }, t: 22, in: { flour: .24, wood: .04 }, out: { food: 1.65 }, site: 'Печёт хлеб из муки на дровах. Рядом с мельницей +20%' },
  granary: { n: 'Амбар', g: 'none', jobs: 0, cost: { wood: 55, stone: 10 }, t: 18, site: 'Запасы +300 за уровень. Гарнизону хватит еды ещё на 160 с за уровень' },
  watchtower: { n: 'Дозорная башня', g: 'none', jobs: 0, cost: { wood: 60, stone: 45 }, t: 25, site: 'Сигнальный костёр расширяет обзор соседних городов при вторжении. Во время осады гарнизон и лучники стреляют сильнее' },
  stakes: { n: 'Колья', g: 'none', jobs: 0, cost: { wood: 35 }, t: 12, site: 'Враг в поле и в проломе бьёт на 10% слабее за уровень' },
  kennel: { n: 'Псарня', g: 'none', jobs: 0, cost: { wood: 40, food: 40 }, t: 16, site: 'Три сторожевых пса за уровень дерутся вместе с ополчением' },
  ballista: { n: 'Башня с баллистой', g: 'none', jobs: 0, cost: { wood: 120, stone: 90, iron: 25 }, t: 40, era: 3, site: 'Во время осады сбивает требушеты, катапульты и башни. Нужна стена' },
  moat: { n: 'Ров', g: 'none', jobs: 0, cost: { wood: 50, gold: 40 }, t: 28, site: 'Вдоль внешней стены. Снижает урон по ней. Таран и башня ждут, пока ров засыпят' },
  inn: { n: 'Таверна', g: 'food', cost: { wood: 50, stone: 15 }, t: 20, in: { grain: .1 }, out: { gold: .16 }, site: 'Тратит зерно на эль. Даёт золото и до +12 к настроению' },
  fish: { n: 'Рыбаки', g: 'food', cost: { wood: 40 }, t: 15, out: { food: .5 }, site: 'Река ×0,7 · море ×1 · океан ×1,5. Косяк рыбы +25%. Лунки на льду −25%' },
  hunt: { n: 'Охотники', g: 'food', cost: { wood: 25 }, t: 12, out: { food: .4, gold: .04 }, site: 'Лес. Дичь на клетке или рядом +50%' },
  lumber: { n: 'Лесопилка', g: 'prod', cost: { wood: 20, gold: 10 }, t: 15, out: { wood: .35 }, site: 'Лес. Каждый соседний лес +10%' },
  quarry: { n: 'Каменоломня', g: 'prod', cost: { wood: 40 }, t: 20, out: { stone: .3 }, site: 'Холмы или горы. Залежи камня +50%' },
  mine: { n: 'Шахта', g: 'prod', cost: { wood: 50, stone: 20 }, t: 25, out: { iron: .16 }, site: 'Холмы, горы или жила железа. Жила +60%' },
  goldmine: { n: 'Золотой рудник', g: 'prod', cost: { wood: 60, stone: 30 }, t: 25, out: { gold: .4 }, site: 'Только золотая жила' },
  forge: { n: 'Кузница', g: 'prod', cost: { wood: 60, stone: 40 }, t: 30, out: { weap: .12 }, in: { wood: .12, iron: .12 }, site: 'Ровная клетка. Рядом с шахтой +20%' },
  storehouse: { n: 'Склад', g: 'none', cost: { wood: 60, stone: 40 }, t: 20, jobs: 0, site: 'Любая клетка. Предел запасов +1000 за уровень' },
  market: { n: 'Рынок', g: 'prod', cost: { wood: 80, stone: 60 }, t: 30, out: { gold: .25 }, era: 2, site: 'Рядом с центром +30%, у реки +20%' },
  academy: { n: 'Академия', g: 'sci', cost: { wood: 60, stone: 40 }, t: 30, out: { know: .15 }, site: 'Ровная клетка. Рядом с храмом или горой +15%' },
  temple: { n: 'Храм', g: 'sci', cost: { wood: 50, stone: 60 }, t: 30, out: { faith: .12 }, site: 'Любая. На холме +20%. Поднимает настроение' },
  yard: { n:'Верфь', g:'army', cost:{wood:60,gold:15}, t:25, site:'Сухой берег. Строит и ремонтирует корабли', jobs:0 },
  barracks: { n: 'Казарма', g: 'army', cost: { wood: 80, stone: 40 }, t: 30, train: 6, site: 'Ровная клетка. Обучает пехоту и лучников' },
  stable: { n: 'Конюшня', g: 'army', cost: { wood: 100, stone: 40, gold: 40 }, t: 30, train: 8, era: 2, site: 'Луг или степь. Кони рядом: обучение вдвое быстрее' },
  workshop: { n: 'Осадная мастерская', g: 'army', cost: { wood: 120, stone: 80 }, t: 35, train: 14, era: 2, site: 'Ровная клетка. Строит осадные машины' },
  garden: { n: 'Сад', g: 'none', jobs: 0, cost: { wood: 40, gold: 30 }, t: 15, era: 1, site: 'Ровная клетка. Настроение +4, выработка −4% за уровень (до 5 уровней на землю)' },
  stocks: { n: 'Колодки', g: 'none', jobs: 0, cost: { wood: 35, stone: 10 }, t: 12, era: 1, site: 'Любая клетка. Выработка +4%, настроение −4, бунты на 15% реже за уровень (до 5)' },
  manatower: { n: 'Башня магов', g: 'sci', cost: { stone: 120, faith: 40 }, t: 40, out: { mana: .08 }, train: 10, era: 4, site: 'Кристалл маны на клетке или рядом: втрое больше' },
};
export const SETTLE = [{ n: 'Нет поселения', cap: 0, plots: 0 }, { n: 'Хутор', cap: 14, plots: 3 },
  { n: 'Деревня', cap: 30, plots: 6, cost: { wood: 150, stone: 80, gold: 60 }, t: 40, era: 1 },
  { n: 'Город', cap: 60, plots: 10, cost: { wood: 350, stone: 200, gold: 150 }, t: 60, era: 2 },
  { n: 'Полис', cap: 100, plots: 15, cost: { wood: 1500, stone: 1200, gold: 800, iron: 200 }, t: 90, era: 3 }];
export const CAP_BONUS = { cap: 20, plots: 2 };
export const SETTLE_NEW = { cost: { wood: 60, food: 40, gold: 25 }, pop: 4, t: 14, per: .08 };
export const ROAD = { cost: { wood: 30, stone: 30 }, t: 15, k: 1.6 };
export const WALL = [{ n: 'Без стен', mul: 1, res: 1, hp: 0 },
  { n: 'Частокол', mul: 1.4, res: 1.1, hp: 300, cost: { wood: 120 }, t: 30, upk: .05, era: 1 },
  { n: 'Каменные стены', mul: 2, res: 1.2, hp: 1000, cost: { wood: 100, stone: 300, gold: 100 }, t: 60, upk: .15, era: 2 },
  { n: 'Бастионы', mul: 3, res: 1.3, hp: 2500, cost: { stone: 900, iron: 150, gold: 300 }, t: 90, upk: .3, era: 4 }];

export const UK = ['spear', 'sword', 'bow', 'horse', 'siege', 'mage', 'mob', 'hunter'];
export const UNIT = {
  spear: { n: 'Копейщики', cost: { weap: 1, gold: 5 }, pop: 1, upk: .04, atk: 4, def: 6, spd: 1, wall: .05, beats: ['horse'], at: 'barracks', era: 1 },
  sword: { n: 'Мечники', cost: { weap: 2, gold: 10 }, pop: 1, upk: .055, atk: 7, def: 6, spd: 1, wall: .06, beats: ['spear'], at: 'barracks', era: 1 },
  bow: { n: 'Лучники', cost: { weap: 1, wood: 10, gold: 8 }, pop: 1, upk: .045, atk: 7, def: 3, spd: 1, wall: .02, beats: ['sword'], at: 'barracks', era: 1 },
  horse: { n: 'Конница', cost: { weap: 2, gold: 20, food: 20 }, pop: 1, upk: .08, atk: 9, def: 5, spd: 1.6, wall: .02, beats: ['bow', 'siege', 'mage'], at: 'stable', era: 2 },
  siege: { n: 'Осадные машины', cost: { wood: 90, stone: 50, gold: 30 }, pop: 2, upk: .12, atk: 2, def: 2, spd: .65, wall: 3.5, beats: [], at: 'workshop', era: 2 },
  mage: { n: 'Маги', cost: { mana: 10, weap: 1, gold: 30 }, pop: 1, upk: .13, atk: 13, def: 4, spd: 1, wall: .5, beats: ['sword', 'spear'], at: 'manatower', era: 4 },
  mob: { n: 'Ополченцы', cost: {}, pop: 1, upk: 0, atk: 2.5, def: 3, spd: 1, wall: .04, beats: [], at: '', era: 1, d: 'Жители с копьями, вилами и дубинами' },
  hunter: { n: 'Охотники', cost: {}, pop: 1, upk: 0, atk: 4, def: 2, spd: 1.1, wall: .01, beats: [], at: '', era: 1, d: 'По три с каждой охотничьей заимки. Стреляют через стену' },
};
export const WAR = { k: .05, beat: 1.5, flank: .25, river: .8, step: 14, range: 3, attr: .003, siegeStarve: 120, unrest: 60, mil: .22, garAtk: 4, garDef: 5, desert: .004 };

export const ERAS = [null, { n: 'Племена', s: 'I', tc: 60 },
  { n: 'Бронза', s: 'II', tc: 200, cost: { know: 200, wood: 200, stone: 100 }, need: 5 },
  { n: 'Железо', s: 'III', tc: 450, cost: { know: 600, stone: 600, iron: 200, gold: 300 }, need: 12 },
  { n: 'Империя', s: 'IV', tc: 900, cost: { know: 1500, stone: 2000, iron: 800, gold: 1000 }, need: 19 },
  { n: 'Магия', s: 'V', tc: 1600, cost: { know: 3500, faith: 1500, mana: 300, gold: 2000 }, need: 26 }];
export const BRANCH = { war: 'Война', eco: 'Хозяйство', bld: 'Строительство', fai: 'Вера', sci: 'Наука' };
// [id, ветка, эпоха, название, описание, эффекты, требования]
export const TECH = [
  ['spears', 'war', 1, 'Бронзовые копья', 'Атака войск +12%', { atk: .12 }], ['drill', 'war', 1, 'Строевая подготовка', 'Обучение войск +40%', { train: .4 }],
  ['plow', 'eco', 1, 'Плуг', 'Еда +20%', { food: .2 }], ['axes', 'eco', 1, 'Стальные топоры', 'Дерево +20%', { wood: .2 }],
  ['masonry', 'bld', 1, 'Каменная кладка', 'Камень +20%, стены прочнее на 15%', { stone: .2, wall: .15 }], ['carts', 'bld', 1, 'Повозки', 'Стройка быстрее на 20%. Обозы идут на 6 с быстрее и прорывают блокаду по дорогам', { build: .2 }],
  ['prayer', 'fai', 1, 'Молитвы', 'Вера +25%', { faith: .25 }], ['writing', 'sci', 1, 'Письменность', 'Знания +20%', { know: .2 }], ['scouts', 'sci', 1, 'Следопыты', 'Армии видят на провинцию дальше', { sight: 1 }],
  ['swords', 'war', 2, 'Железные мечи', 'Атака +15%', { atk: .15 }, ['spears']], ['shields', 'war', 2, 'Щиты', 'Защита войск +15%', { def: .15 }], ['pontoon', 'war', 2, 'Понтоны', 'Реки не ослабляют атаку', { river: 1 }, ['drill']],
  ['picks', 'eco', 2, 'Кирки', 'Железо и камень +20%', { iron: .2, stone: .2 }, ['axes']], ['coin', 'eco', 2, 'Чеканка', 'Золото +20%', { gold: .2 }],
  ['roads', 'bld', 2, 'Мощёные дороги', 'Армии по дорогам быстрее ещё на 25%', { road: .25 }, ['carts']], ['cellars', 'bld', 2, 'Погреба', 'Предел запасов +30%', { store: .3 }],
  ['feasts', 'fai', 2, 'Праздники', 'Настроение +8', { mood: 8 }, ['prayer']], ['school', 'sci', 2, 'Школы', 'Знания +20%', { know: .2 }, ['writing']],
  ['stirrup', 'war', 3, 'Стремена', 'Конница: атака +25%', { horse: .25 }, ['shields']], ['rams', 'war', 3, 'Тараны', 'Урон по стенам +50%', { siege: .5 }, ['swords']],
  ['smith', 'eco', 3, 'Кузнечное дело', 'Оружие +35%', { weap: .35 }, ['picks']], ['irrig', 'eco', 3, 'Орошение', 'Еда +20%, рост жителей +20%', { food: .2, grow: .2 }, ['plow']], ['guilds', 'eco', 3, 'Гильдии', 'Дерево, камень, железо +10%', { wood: .1, stone: .1, iron: .1 }, ['coin']],
  ['fort', 'bld', 3, 'Крепостное дело', 'Стены прочнее на 30%', { wall: .3 }, ['masonry']], ['arch', 'bld', 3, 'Архитектура', 'Постройки и поселения на 15% дешевле', { cost: .15 }, ['cellars']],
  ['prophet', 'fai', 3, 'Пророки', 'Силы на 20% дешевле', { power: .2 }, ['feasts']], ['maps', 'sci', 3, 'Карты', 'Снабжение на 2 провинции дальше', { supply: 2 }, ['scouts']],
  ['elite', 'war', 4, 'Гвардия', 'Атака и защита +12%', { atk: .12, def: .12 }, ['swords', 'shields']], ['ballist', 'war', 4, 'Баллистика', 'Лучники +25%, осада +30%', { bow: .25, siege: .3 }, ['rams']],
  ['banks', 'eco', 4, 'Банки', 'Золото +25%', { gold: .25 }, ['guilds']], ['mills', 'eco', 4, 'Мельницы', 'Еда +25%', { food: .25 }, ['irrig']],
  ['aqueduct', 'bld', 4, 'Акведуки', 'Предел жителей +20%', { cap: .2 }, ['arch']], ['bastion', 'bld', 4, 'Бастионный фронт', 'Ополчение вдвое сильнее', { militia: 1 }, ['fort']],
  ['cult', 'fai', 4, 'Культ героев', 'Вера +30%, боевой дух падает медленнее', { faith: .3, morale: .3 }, ['prophet']], ['univ', 'sci', 4, 'Университеты', 'Знания +30%', { know: .3 }, ['school']], ['logist', 'sci', 4, 'Логистика', 'Армии идут быстрее на 20%', { speed: .2 }, ['maps']],
  ['runes', 'war', 5, 'Рунные клинки', 'Атака +20%', { atk: .2 }, ['elite']], ['golem', 'war', 5, 'Големы', 'Осада +50%, защита +10%', { siege: .5, def: .1 }, ['ballist']],
  ['alchemy', 'eco', 5, 'Алхимия', 'Золото и железо +25%', { gold: .25, iron: .25 }, ['banks']], ['garden', 'eco', 5, 'Живые сады', 'Еда и рост +30%', { food: .3, grow: .3 }, ['mills']],
  ['levit', 'bld', 5, 'Левитация', 'Стройка быстрее на 50%', { build: .5 }, ['aqueduct']], ['ward', 'bld', 5, 'Обереги', 'Стены прочнее на 40%', { wall: .4 }, ['bastion']],
  ['wrath', 'fai', 5, 'Гнев богов', 'Силы бьют на 40% сильнее', { wrath: .4 }, ['cult']], ['ley', 'sci', 5, 'Линии силы', 'Мана +60%', { mana: .6 }, ['univ']], ['oracle', 'sci', 5, 'Оракул', 'Знания +30%', { know: .3 }, ['univ']],
].map(([id, br, era, n, d, m, req = []]) => ({ id, br, era, n, d, m, req }));
export const TB = Object.fromEntries(TECH.map(t => [t.id, t]));
// Совершенства: бесконечные уровни с 4-й эпохи, каждый +3%
export const PERF = { war: { n: 'Боевое искусство', m: ['atk', 'def'], r: 'iron' }, eco: { n: 'Изобилие', m: ['food', 'wood', 'gold'], r: 'wood' }, bld: { n: 'Зодчество', m: ['wall', 'store'], r: 'stone' }, fai: { n: 'Благочестие', m: ['faith'], r: 'gold' }, sci: { n: 'Мудрость', m: ['know', 'mana'], r: 'gold' } };
export const PERFK = { era: 4, know: 1500, mat: 1000, grow: 1.15, eff: .03 };

// Покровительство бога: у союзников выгодно брать разные
export const DOMAINS = {
  war: { n: 'Бог войны', d: 'Войска +10% атаки. Метеор и Стена огня вдвое чаще', m: { atk: .1 }, pw: ['meteor', 'firewall'] },
  harvest: { n: 'Бог урожая', d: 'Еда и рост +15%. Дождь и Исцеление вдвое чаще', m: { food: .15, grow: .15 }, pw: ['rain', 'heal'] },
  craft: { n: 'Бог ремёсел', d: 'Дерево, камень, железо +12%. Землетрясение и Благодать вдвое чаще', m: { wood: .12, stone: .12, iron: .12 }, pw: ['quake', 'bless'] },
  wisdom: { n: 'Бог мудрости', d: 'Знания и вера +12%. Откровение и Мор вдвое чаще', m: { know: .12, faith: .12 }, pw: ['reveal', 'plague'] },
};
// on: куда применять (own — свои и союзные земли, foe — враг, any — любая). Две разные силы союзников в одно место за 15 с — «Союз богов» ×1.6
export const POWERS = {
  bless: { n: 'Благодать', cost: 40, cd: 60, era: 1, on: 'own', dur: 30, d: 'Своя провинция: выпуск и сила войск +25% на 30 с' },
  rain: { n: 'Дождь', cost: 50, cd: 90, era: 1, on: 'own', dur: 60, d: 'Провинция и соседи: еда и рост +50% на минуту' },
  reveal: { n: 'Откровение', cost: 30, cd: 45, era: 1, on: 'any', dur: 60, d: 'Открывает земли в радиусе 4 на минуту' },
  meteor: { n: 'Метеор', cost: 150, cd: 120, era: 2, on: 'foe', d: 'Убивает 35% войск и четверть жителей' },
  quake: { n: 'Землетрясение', cost: 200, cd: 180, era: 3, on: 'foe', d: 'Стены теряют 60% прочности' },
  firewall: { n: 'Стена огня', cost: 160, cd: 150, era: 3, on: 'any', dur: 40, d: 'Кто войдёт в провинцию, теряет 20% войска. 40 с' },
  heal: { n: 'Исцеление', cost: 180, cd: 180, era: 3, on: 'own', d: 'Войска в провинции восстанавливают дух, ряды +20%' },
  plague: { n: 'Мор', cost: 350, cd: 240, era: 4, on: 'foe', d: 'Враг в провинции и у соседей теряет 15% войск и жителей' },
};
// Страх и любовь: сады и колодки (за уровень, предел ±5)
export const FEAR = { max: 5, mood: 4, out: .04, riot: .15 };
// Наёмники: появляются сразу, жители не нужны. Цена растёт на 25% за каждый прошлый найм этого отряда, cd — общая перезарядка в секундах
export const MERCS = {
  militia: { n: 'Вольная дружина', d: 'Дешёвые копейщики и мечники. Держат стены и ворота', u: { spear: 14, sword: 6 }, cost: { gold: 160 }, era: 1, cd: 180 },
  archers: { n: 'Лесные стрелки', d: 'Лучники против мечников и для обороны стен', u: { bow: 16 }, cost: { gold: 200 }, era: 1, cd: 180 },
  riders: { n: 'Степная орда', d: 'Быстрая конница: догоняет обозы, бьёт лучников и машины', u: { horse: 14 }, cost: { gold: 380 }, era: 2, cd: 240 },
  sappers: { n: 'Осадная артель', d: 'Осадные машины с прикрытием мечников. Ломают стены', u: { siege: 4, sword: 10 }, cost: { gold: 520 }, era: 2, cd: 300 },
};
export const MERC = { grow: 1.25, era: .25 };
// Пир: золото и еда растут с населением провинции
export const FEAST = { t: 90, gold: 30, food: 40, goldPop: 1.5, foodPop: 3, mood: 15, grow: .5 };
export const COMBO = { win: 15, k: 1.6 };
export const WONDER = { n: 'Чудо света', stages: 5, per: { wood: 4000, stone: 4000, iron: 800, gold: 1500, faith: 600 }, hold: 300, era: 4, share: .3 };
export const wonderHold = st => st.opts.campaign ? 15*60 : WONDER.hold;
export const wonderBuild = st => st.opts.campaign ? 5*60 : 0;
export const SHRINE = { need: [3, 5, 5, 5], hold: 480, faith: .8 };
/** Сколько секунд держать святыни; в кампании дольше, чтобы не было ранней победы. */
export const shrineHold = st => st.opts?.campaign ? 15*60 : SHRINE.hold;
export const ROLES = { food: 'Еда', prod: 'Производство', sci: 'Наука и вера', army: 'Армия', bal: 'Равновесие' };
export const DIP = { st: { war: 'Война', peace: 'Мир', ally: 'Союз' }, gift: 50 };
