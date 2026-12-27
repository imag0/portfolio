import type { MapStyle } from "./hill";

/**
 * Досок две, и у каждой свои клетки, районы и дорога. Номера клеток не пересекаются: сначала город, за ним острова.
 * Поэтому CELLS[номер] годится всюду, а доску спрашивают только там, где перебирают её целиком (boardOf).
 *
 * Город: кольцо неправильной формы из 42 клеток и три переулка, которые отходят от него и возвращаются.
 * Файл без зависимостей: его читают и правила на сервере, и 3D-сцена на планшете.
 */

export type CellKind = "start" | "point" | "casino" | "races" | "shark" | "fbi" | "transport" | "event" | "job" | "alley" | "dock" | "volcano";

export type Cell = {
  id: number;
  kind: CellKind;
  name: string;
  /** короткая вывеска для 3D-города */
  sign: string;
  district: number;
  /** цена для колоды: какая из них достанется этой точке, решает раздача в начале партии (см. dealPrices) */
  price: number;
  next: number[];
};

/** perk — какая из наград за целый район (DISTRICT_PERKS) достаётся его хозяину. */
export type District = { name: string; color: string; dark: string; perk: number };

export const DISTRICTS: District[] = [
  { name: "Свалка", color: "#9a6b3f", dark: "#5f3f22", perk: 0 },
  { name: "Порт", color: "#2f8fb3", dark: "#155a75", perk: 1 },
  { name: "Рынок", color: "#d9822b", dark: "#8c4c0c", perk: 2 },
  { name: "Автострада", color: "#7d8b99", dark: "#46525e", perk: 3 },
  { name: "Набережная", color: "#2ba084", dark: "#0f6350", perk: 4 },
  { name: "Бетонка", color: "#b34a3c", dark: "#7a241a", perk: 5 },
  { name: "Променад", color: "#c04f8a", dark: "#83255a", perk: 6 },
  { name: "Холм", color: "#4c5fc4", dark: "#2a3a8c", perk: 7 },
  { name: "Окраина", color: "#93a820", dark: "#55630c", perk: 8 },
  { name: "Театральная", color: "#8447b0", dark: "#4f2272", perk: 9 },
  // острова
  { name: "Пристань", color: "#3f7fa8", dark: "#1c4d68", perk: 3 },
  { name: "Базар", color: "#d9822b", dark: "#8c4c0c", perk: 2 },
  { name: "Пляж", color: "#d95f4b", dark: "#8c2f1f", perk: 6 },
  { name: "Бульвар", color: "#c04f8a", dark: "#83255a", perk: 0 },
  { name: "Подножие", color: "#8f6b4a", dark: "#553a22", perk: 5 },
  { name: "Кратер", color: "#a63a2e", dark: "#661c14", perk: 1 },
  { name: "Марина", color: "#2ba084", dark: "#0f6350", perk: 4 },
  { name: "Дворцы", color: "#8447b0", dark: "#4f2272", perk: 7 },
];

type Seed = [CellKind, string, string, number?, number?];
const p = (district: number, name: string, sign: string, price: number): Seed => ["point", name, sign, district, price];

const RING: Seed[] = [
  ["start", "Дом Семьи", "СЕМЬЯ"],
  p(0, "Шиномонтаж «У Лысого»", "ШИНЫ", 100),
  p(0, "Химчистка «Без следов»", "ХИМЧИСТКА", 110),
  p(0, "Вывоз мусора «Чистая совесть»", "МУСОР", 120),
  ["event", "Судьба за углом", "СУДЬБА"],
  ["transport", "Паром «Авось», нижний причал", "ПАРОМ"],
  p(1, "Склад №13", "СКЛАД №13", 140),
  p(1, "Рыба «Вчерашняя»", "РЫБА", 150),
  p(1, "Кран «Случайный»", "КРАН", 160),
  ["shark", "Дядя Процент", "ДЯДЯ ПРОЦЕНТ"],
  p(2, "Мясная «Фарш и точка»", "МЯСО", 180),
  p(2, "Пекарня «Последний батон»", "БАТОН", 190),
  p(2, "Ломбард «Бабушкины зубы»", "ЛОМБАРД", 200),
  ["fbi", "ФБР", "ФБР"],
  p(8, "Гараж «Там ничего нет»", "ГАРАЖ", 200),
  p(8, "Ларёк «Без сдачи»", "ЛАРЁК", 210),
  p(8, "Тир «Мимо»", "ТИР", 210),
  ["job", "Крупное дело", "ДЕЛО"],
  p(3, "Автосалон «Скрути сам»", "АВТО", 220),
  p(3, "Мойка «Отмоем»", "МОЙКА", 230),
  p(3, "Качалка «Аргумент»", "КАЧАЛКА", 240),
  ["casino", "Казино «Мамин кошелёк»", "КАЗИНО"],
  p(4, "Мотель «Почасовой»", "МОТЕЛЬ", 260),
  p(4, "Бар «У нотариуса»", "БАР", 270),
  p(4, "Лодки «В один конец»", "ЛОДКИ", 280),
  ["event", "Судьба за углом", "СУДЬБА"],
  p(5, "«Цемент и сыновья»", "ЦЕМЕНТ", 300),
  ["transport", "Паром «Авось», верхний причал", "ПРИСТАНЬ"],
  p(5, "Стройка века", "СТРОЙКА", 310),
  p(5, "Похоронное бюро «До свидания»", "ДО СВИДАНИЯ", 320),
  ["races", "Ипподром «Подкова»", "ИППОДРОМ"],
  p(6, "Клуб «Три туза»", "ТРИ ТУЗА", 350),
  p(6, "Ресторан «Тётя Муся»", "ТЁТЯ МУСЯ", 360),
  p(6, "Отель «Без свидетелей»", "ОТЕЛЬ", 380),
  ["fbi", "ФБР", "ФБР"],
  p(9, "Театр «Не верю»", "ТЕАТР", 390),
  p(9, "Музей «Всё своё»", "МУЗЕЙ", 400),
  p(9, "Антиквар «Вчера сделали»", "АНТИКВАР", 410),
  ["job", "Крупное дело", "ДЕЛО"],
  p(7, "Стоматология «Золотой запас»", "ЗУБЫ", 420),
  p(7, "Адвокаты «Сухими из воды»", "АДВОКАТЫ", 440),
  p(7, "Вилла «Законный доход»", "ВИЛЛА", 480),
];

export const RING_SIZE = RING.length;
/** Клеток на каждом острове. */
export const ISLE_SIZE = 10;

/** Переулок: с какой клетки уходит, сколько клеток, куда возвращается. */
export const ALLEYS = [
  { from: 6, to: 13, length: 3, name: "Мокрый переулок" },
  { from: 18, to: 23, length: 2, name: "Кривой проезд" },
  { from: 29, to: 36, length: 3, name: "Тупик, который не тупик" },
];

/** Острова: у каждого своя петля из десяти клеток, все четыре сходятся на площади. */
const ISLES_LIST: { name: string; cells: Seed[] }[] = [
  {
    name: "Рыбачий",
    cells: [
      p(10, "Катамараны «Назад сами»", "КАТАМАРАНЫ", 100),
      p(10, "Снасти «Клюёт у всех»", "СНАСТИ", 110),
      p(10, "Ледник «Рыба не дышит»", "ЛЕДНИК", 130),
      ["transport", "Паром «Авось», рыбачий причал", "ПРИСТАНЬ"],
      ["shark", "Дядя Процент", "ДЯДЯ ПРОЦЕНТ"],
      ["event", "Судьба под пальмой", "СУДЬБА"],
      ["dock", "Причал дирижабля", "ПРИЧАЛ"],
      p(11, "Сувениры «Магнит на память»", "СУВЕНИРЫ", 150),
      p(11, "Фрукты «Немытые»", "ФРУКТЫ", 160),
      p(11, "Тапки «Оба левые»", "ТАПКИ", 180),
    ],
  },
  {
    name: "Курортный",
    cells: [
      p(12, "Шезлонги «Уже занято»", "ШЕЗЛОНГИ", 190),
      p(12, "Массаж «Полегчает»", "МАССАЖ", 200),
      p(12, "Мороженое «Растаяло»", "МОРОЖЕНОЕ", 210),
      ["transport", "Паром «Авось», курортный причал", "ПАРОМ"],
      ["races", "Ипподром «Песок и подкова»", "ИППОДРОМ"],
      ["job", "Крупное дело", "ДЕЛО"],
      ["dock", "Причал дирижабля", "ПРИЧАЛ"],
      p(13, "Пиццерия «Без вопросов»", "ПИЦЦА", 230),
      p(13, "Караоке «Пой, свидетель»", "КАРАОКЕ", 240),
      p(13, "Фото с попугаем «Он всё повторит»", "ПОПУГАЙ", 260),
    ],
  },
  {
    name: "Вулкан",
    cells: [
      p(14, "Термы «Сварим вкрутую»", "ТЕРМЫ", 270),
      p(14, "Грязелечебница «Чистая грязь»", "ГРЯЗИ", 280),
      p(14, "Экскурсии «Туда точно»", "ЭКСКУРСИИ", 290),
      ["event", "Судьба под пальмой", "СУДЬБА"],
      ["fbi", "ФБР", "ФБР"],
      ["volcano", "Вулкан «Не буди»", "ВУЛКАН"],
      ["dock", "Причал дирижабля", "ПРИЧАЛ"],
      p(15, "Шашлычная «На лаве»", "ШАШЛЫК", 310),
      p(15, "Телескоп «Пока тихо»", "ТЕЛЕСКОП", 320),
      p(15, "Страховая «Кроме вулкана»", "СТРАХОВКА", 340),
    ],
  },
  {
    name: "Золотой",
    cells: [
      p(16, "Яхт-клуб «Чья яхта»", "ЯХТЫ", 360),
      p(16, "Водолазы «Ищем не то»", "ВОДОЛАЗЫ", 370),
      p(16, "Гольф «Девятнадцатая лунка»", "ГОЛЬФ", 390),
      ["job", "Крупное дело", "ДЕЛО"],
      ["event", "Судьба под пальмой", "СУДЬБА"],
      ["fbi", "ФБР", "ФБР"],
      ["dock", "Причал дирижабля", "ПРИЧАЛ"],
      p(17, "Ювелирный «Блестит и ладно»", "ЮВЕЛИР", 420),
      p(17, "Курорт «Всё включено, даже ты»", "КУРОРТ", 440),
      p(17, "Дворец «Скромненько»", "ДВОРЕЦ", 480),
    ],
  },
];
export const ISLE_NAMES = ISLES_LIST.map((x) => x.name);
/** Остров, где стоит вулкан. */
export const VOLCANO = 2;

function build(): Cell[] {
  const cells: Cell[] = RING.map(([kind, name, sign, district = -1, price = 0], id) => ({
    id,
    kind,
    name,
    sign,
    district,
    price,
    next: [(id + 1) % RING_SIZE],
  }));
  for (const alley of ALLEYS) {
    const first = cells.length;
    cells[alley.from].next.push(first);
    for (let i = 0; i < alley.length; i++) {
      cells.push({ id: first + i, kind: "alley", name: alley.name, sign: "", district: -1, price: 0, next: [i + 1 < alley.length ? first + i + 1 : alley.to] });
    }
  }
  const home = cells.length;
  cells.push({ id: home, kind: "start", name: "Площадь Дона", sign: "ПЛОЩАДЬ", district: -1, price: 0, next: ISLES_LIST.map((_, k) => home + 1 + k * ISLE_SIZE) });
  for (const isle of ISLES_LIST)
    isle.cells.forEach(([kind, name, sign, district = -1, price = 0], i) => {
      const id = cells.length;
      cells.push({ id, kind, name, sign, district, price, next: [i + 1 < ISLE_SIZE ? id + 1 : home] });
    });
  return cells;
}

export const CELLS = build();
/** Клетки города: кольцо и переулки. Номера те же, что в CELLS. */
export const TOWN_CELLS = CELLS.slice(0, RING_SIZE + ALLEYS.reduce((n, a) => n + a.length, 0));
export const CASINO = CELLS.findIndex((c) => c.kind === "casino");
export const MAX_LEVEL = 3;
export const LEVEL_NAMES = ["Точка", "Заведение", "Дворец", "Империя"];

export const pointsOf = (district: number) => CELLS.filter((c) => c.district === district).map((c) => c.id);
/** Точки, которые переулок обходит стороной: их хозяевам платят за проход. */
export const bypassed = (alley: number) => CELLS.filter((c) => c.kind === "point" && c.id > ALLEYS[alley].from && c.id < ALLEYS[alley].to).map((c) => c.id);
/** Какой переулок начинается на этой клетке; -1, если никакого. */
export const alleyAt = (cell: number) => ALLEYS.findIndex((a) => a.from === cell);
export const isAsset = (id: number) => CELLS[id].kind === "point";
/** Клетка, с которой сюда приходят, если идти назад. С площади ноги несут на остров isle, в самый его конец. */
export function before(cell: number, isle = 0): number {
  if (cell < RING_SIZE) return (cell + RING_SIZE - 1) % RING_SIZE;
  return cell === ISLES.home ? lastOf(isle) : CELLS.find((c) => c.next.includes(cell))!.id;
}

export type Board = { home: number; cells: number[]; points: number[]; districts: number[]; /** два причала парома */ ferry: number[] };
function boardFrom(cells: Cell[], home: number): Board {
  const of = (kind: CellKind) => cells.filter((c) => c.kind === kind).map((c) => c.id);
  return { home, cells: cells.map((c) => c.id), points: of("point"), districts: [...new Set(cells.filter((c) => c.district >= 0).map((c) => c.district))].sort((a, b) => a - b), ferry: of("transport") };
}
export const TOWN = boardFrom(TOWN_CELLS, 0);
export const ISLES = boardFrom(CELLS.slice(TOWN_CELLS.length), TOWN_CELLS.length);
export const isIsles = (style?: MapStyle) => style === "isles";
/** Доска партии. Кольцо и склон — один и тот же город, нарисованный по-разному. */
export const boardOf = (g: { style?: MapStyle }) => (isIsles(g.style) ? ISLES : TOWN);

/** На каком острове клетка; -1 для площади и города. */
export const isleOf = (cell: number) => (cell <= ISLES.home ? -1 : Math.floor((cell - ISLES.home - 1) / ISLE_SIZE));
export const firstOf = (isle: number) => ISLES.home + 1 + isle * ISLE_SIZE;
const lastOf = (isle: number) => firstOf(isle) + ISLE_SIZE - 1;
export const cellsOf = (isle: number) => Array.from({ length: ISLE_SIZE }, (_, i) => firstOf(isle) + i);
/** Причал дирижабля на острове. */
export const dockOf = (isle: number) => cellsOf(isle).find((c) => CELLS[c].kind === "dock")!;

/** Как клетки назывались на прежней карте из 40 клеток, по порядку: партии, начатые на ней, переезжают по вывескам. */
export const OLD_SIGNS = ["СЕМЬЯ", "ШИНЫ", "СУДЬБА", "ХИМЧИСТКА", "МУСОР", "ПАРОМ", "СКЛАД №13", "РЫБА", "ДЯДЯ ПРОЦЕНТ", "КРАН", "ДЕЛО", "МЯСО", "БАТОН", "ЛОМБАРД", "ФБР", "ФБР", "АВТО", "МОЙКА", "СУДЬБА", "КАЧАЛКА", "КАЗИНО", "МОТЕЛЬ", "БАР", "ДЕЛО", "ЛОДКИ", "СУДЬБА", "СУДЬБА", "ЦЕМЕНТ", "СТРОЙКА", "ДО СВИДАНИЯ", "ИППОДРОМ", "ТРИ ТУЗА", "ТЁТЯ МУСЯ", "ФБР", "ОТЕЛЬ", "ДЕЛО", "ДЕЛО", "ЗУБЫ", "АДВОКАТЫ", "ВИЛЛА"];
/** Старая клетка на новой карте: та же вывеска, а если таких несколько, ближайшая по дороге. */
export function moved(old: number): number {
  const sign = OLD_SIGNS[old];
  // переулки остались теми же тремя
  if (!sign) return Math.min(TOWN_CELLS.length - 1, old + RING_SIZE - OLD_SIGNS.length);
  const near = (old * RING_SIZE) / OLD_SIGNS.length;
  return TOWN_CELLS.filter((c) => c.sign === sign).sort((a, b) => Math.abs(a.id - near) - Math.abs(b.id - near))[0].id;
}
// ---------- форма на плоскости ----------

export type XZ = [number, number];

/** Опорные точки замкнутой кривой. Нарочно неровные: берег, выступ порта, холм. */
const SHAPE: XZ[] = [
  [-19, 11], [-10, 13.5], [-2, 11.6], [6, 13.6], [15, 12.4], [21, 8], [19.4, 1.6], [22, -4.6],
  [16.5, -11.4], [8, -9.8], [1.5, -13], [-7, -11], [-13.5, -13.2], [-20.5, -9.4], [-18.4, -2.6], [-22.4, 4.4],
];

function catmull(a: XZ, b: XZ, c: XZ, d: XZ, t: number): XZ {
  const f = (i: 0 | 1) =>
    0.5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t * t * t);
  return [f(0), f(1)];
}

/** Плотная ломаная вдоль кольца: по ней же рисуется дорога. */
export const RING_PATH: XZ[] = SHAPE.flatMap((_, i) => {
  const at = (k: number) => SHAPE[(k + SHAPE.length) % SHAPE.length];
  return Array.from({ length: 24 }, (_, s) => catmull(at(i - 1), at(i), at(i + 1), at(i + 2), s / 24));
});

function along(path: XZ[], count: number, closed: boolean): XZ[] {
  const list = closed ? [...path, path[0]] : path;
  const lengths = [0];
  for (let i = 1; i < list.length; i++) lengths.push(lengths[i - 1] + Math.hypot(list[i][0] - list[i - 1][0], list[i][1] - list[i - 1][1]));
  const total = lengths[lengths.length - 1];
  return Array.from({ length: count }, (_, k) => {
    const want = closed ? (total * k) / count : (total * (k + 1)) / (count + 1);
    let i = 1;
    while (i < list.length - 1 && lengths[i] < want) i++;
    const t = (want - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
    return [list[i - 1][0] + (list[i][0] - list[i - 1][0]) * t, list[i - 1][1] + (list[i][1] - list[i - 1][1]) * t] as XZ;
  });
}

const ringSpots = along(RING_PATH, RING_SIZE, true);

/** Наружная нормаль кольца в клетке. */
function normal(id: number): XZ {
  const a = ringSpots[(id + RING_SIZE - 1) % RING_SIZE];
  const b = ringSpots[(id + 1) % RING_SIZE];
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const d = Math.hypot(dx, dz) || 1;
  // кольцо обходится против часовой стрелки, если смотреть сверху, поэтому поворот всегда в одну сторону
  return [-dz / d, dx / d];
}

/** Переулки ныряют внутрь кольца и возвращаются. depth — насколько глубоко на входе и на выходе. */
const DEPTH: [number, number][] = [[8.5, 9.5], [6.5, 6], [6, 7]];
export const ALLEY_PATHS: XZ[][] = ALLEYS.map(({ from, to }, k) => {
  const a = ringSpots[from];
  const b = ringSpots[to];
  const [na, nb] = [normal(from), normal(to)];
  const c1: XZ = [a[0] - na[0] * DEPTH[k][0], a[1] - na[1] * DEPTH[k][0]];
  const c2: XZ = [b[0] - nb[0] * DEPTH[k][1], b[1] - nb[1] * DEPTH[k][1]];
  return Array.from({ length: 33 }, (_, i) => {
    const t = i / 32;
    const u = 1 - t;
    const at = (j: 0 | 1) => u ** 3 * a[j] + 3 * u * u * t * c1[j] + 3 * u * t * t * c2[j] + t ** 3 * b[j];
    return [at(0), at(1)] as XZ;
  });
});

export const SPOTS: XZ[] = [...ringSpots, ...ALLEYS.flatMap((alley, i) => along(ALLEY_PATHS[i], alley.length, false))];

/** Куда от клетки смотрит её здание. Камера стоит на юге, поэтому дома всегда за дорогой и ничего не заслоняют. */
/** Поправки: здесь за клеткой начинается переулок или дома соседей слишком близко. */
const ASIDE: Record<number, XZ> = {
  6: [-0.5, -0.86], 11: [-0.33, -0.94], 12: [-0.3, -0.95], 13: [1, 0.25], 14: [1, 0], 15: [1, 0], 23: [0, -1], 24: [0.08, -1], 25: [0.1, -1], 26: [0.1, -1], 29: [-0.2, -0.98], 30: [0, -1], 31: [0.05, -1], 36: [-1, 0], 37: [-1, -0.04], 38: [-1, 0.05], 39: [-1, 0.09], 41: [-0.98, 0.1],
};
export function behind(id: number): XZ {
  if (id >= RING_SIZE) return [0, -1];
  if (ASIDE[id]) return ASIDE[id];
  const [x, z] = normal(id);
  return z > 0.35 ? [-x, -z] : [x, z];
}

/** Длинный переход на островах: мост к площади или разворот на мысу. */
export const isLong = (a: number, b: number) => a === ISLES.home || b === ISLES.home || (isleOf(a) === isleOf(b) && Math.min(a, b) - firstOf(isleOf(a)) === ISLE_SIZE / 2 - 1 && Math.abs(a - b) === 1);
