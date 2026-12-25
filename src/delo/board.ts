/**
 * Карта: кольцо неправильной формы из 40 клеток и три переулка, которые отходят от него и возвращаются.
 * Файл без зависимостей: его читают и правила на сервере, и 3D-сцена на планшете.
 */

export type CellKind = "start" | "point" | "casino" | "races" | "shark" | "fbi" | "transport" | "event" | "job" | "alley";

export type Cell = {
  id: number;
  kind: CellKind;
  name: string;
  /** короткая вывеска для 3D-города */
  sign: string;
  district: number;
  price: number;
  rent: number;
  next: number[];
};

export type District = { name: string; color: string; dark: string };

export const DISTRICTS: District[] = [
  { name: "Свалка", color: "#9a6b3f", dark: "#5f3f22" },
  { name: "Порт", color: "#2f8fb3", dark: "#155a75" },
  { name: "Рынок", color: "#d9822b", dark: "#8c4c0c" },
  { name: "Автострада", color: "#7d8b99", dark: "#46525e" },
  { name: "Набережная", color: "#2ba084", dark: "#0f6350" },
  { name: "Бетонка", color: "#b34a3c", dark: "#7a241a" },
  { name: "Променад", color: "#c04f8a", dark: "#83255a" },
  { name: "Холм", color: "#4c5fc4", dark: "#2a3a8c" },
];

type Seed = [CellKind, string, string, number?, number?];
const p = (district: number, name: string, sign: string, price: number): Seed => ["point", name, sign, district, price];

const RING: Seed[] = [
  ["start", "Дом Семьи", "СЕМЬЯ"],
  p(0, "Шиномонтаж «У Лысого»", "ШИНЫ", 100),
  ["event", "Новости с улицы", "НОВОСТИ"],
  p(0, "Химчистка «Без следов»", "ХИМЧИСТКА", 110),
  p(0, "Вывоз мусора «Чистая совесть»", "МУСОР", 120),
  ["transport", "Паром «Авось»", "ПАРОМ"],
  p(1, "Склад №13", "СКЛАД №13", 140),
  p(1, "Рыба «Вчерашняя»", "РЫБА", 150),
  ["shark", "Дядя Процент", "ДЯДЯ ПРОЦЕНТ"],
  p(1, "Кран «Случайный»", "КРАН", 160),
  ["job", "Крупное дело", "ДЕЛО"],
  p(2, "Мясная «Фарш и точка»", "МЯСО", 180),
  p(2, "Пекарня «Последний батон»", "БАТОН", 190),
  p(2, "Ломбард «Бабушкины зубы»", "ЛОМБАРД", 200),
  ["fbi", "ФБР", "ФБР"],
  ["transport", "Вокзал «Двое с чемоданом»", "ВОКЗАЛ"],
  p(3, "Автосалон «Скрути сам»", "АВТО", 220),
  p(3, "Мойка «Отмоем»", "МОЙКА", 230),
  ["event", "Новости с улицы", "НОВОСТИ"],
  p(3, "Качалка «Аргумент»", "КАЧАЛКА", 240),
  ["casino", "Казино «Мамин кошелёк»", "КАЗИНО"],
  p(4, "Мотель «Почасовой»", "МОТЕЛЬ", 260),
  p(4, "Бар «У нотариуса»", "БАР", 270),
  ["job", "Крупное дело", "ДЕЛО"],
  p(4, "Лодки «В один конец»", "ЛОДКИ", 280),
  ["transport", "Фургон с мороженым", "МОРОЖЕНОЕ"],
  ["event", "Новости с улицы", "НОВОСТИ"],
  p(5, "«Цемент и сыновья»", "ЦЕМЕНТ", 300),
  p(5, "Стройка века", "СТРОЙКА", 310),
  p(5, "Похоронное бюро «До свидания»", "ДО СВИДАНИЯ", 320),
  ["races", "Ипподром «Подкова»", "ИППОДРОМ"],
  p(6, "Клуб «Три туза»", "ТРИ ТУЗА", 350),
  p(6, "Ресторан «Тётя Муся»", "ТЁТЯ МУСЯ", 360),
  ["fbi", "ФБР", "ФБР"],
  p(6, "Отель «Без свидетелей»", "ОТЕЛЬ", 380),
  ["transport", "Лимузин на свадьбу", "ЛИМУЗИН"],
  ["job", "Крупное дело", "ДЕЛО"],
  p(7, "Стоматология «Золотой запас»", "ЗУБЫ", 420),
  p(7, "Адвокаты «Сухими из воды»", "АДВОКАТЫ", 440),
  p(7, "Вилла «Законный доход»", "ВИЛЛА", 480),
];

export const RING_SIZE = RING.length;

/** Переулок: с какой клетки уходит, сколько клеток, куда возвращается. */
export const ALLEYS = [
  { from: 6, to: 13, length: 3, name: "Мокрый переулок" },
  { from: 17, to: 22, length: 2, name: "Кривой проезд" },
  { from: 28, to: 35, length: 3, name: "Тупик, который не тупик" },
];

function build(): Cell[] {
  const cells: Cell[] = RING.map(([kind, name, sign, district = -1, price = 0], id) => ({
    id,
    kind,
    name,
    sign,
    district,
    price,
    rent: Math.round((price * 0.4) / 10) * 10,
    next: [(id + 1) % RING_SIZE],
  }));
  for (const alley of ALLEYS) {
    const first = cells.length;
    cells[alley.from].next.push(first);
    for (let i = 0; i < alley.length; i++) {
      cells.push({ id: first + i, kind: "alley", name: alley.name, sign: "", district: -1, price: 0, rent: 0, next: [i + 1 < alley.length ? first + i + 1 : alley.to] });
    }
  }
  return cells;
}

export const CELLS = build();
export const CASINO = CELLS.findIndex((c) => c.kind === "casino");
export const CASINO_PRICE = 700;
export const MAX_LEVEL = 3;
export const LEVEL_NAMES = ["Точка", "Заведение", "Дворец", "Империя"];

export const pointsOf = (district: number) => CELLS.filter((c) => c.district === district).map((c) => c.id);
/** Точки, которые переулок обходит стороной: их хозяевам платят за проход. */
export const bypassed = (alley: number) => CELLS.filter((c) => c.kind === "point" && c.id > ALLEYS[alley].from && c.id < ALLEYS[alley].to).map((c) => c.id);
/** Какой переулок начинается на этой клетке; -1, если никакого. */
export const alleyAt = (cell: number) => ALLEYS.findIndex((a) => a.from === cell);
export const isAsset = (id: number) => CELLS[id].kind === "point" || id === CASINO;
export const priceOf = (id: number) => (id === CASINO ? CASINO_PRICE : CELLS[id].price);
export const buildCost = (id: number) => Math.round((CELLS[id].price * 0.4) / 10) * 10;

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
  6: [-0.55, -0.83], 12: [-0.71, -0.71], 13: [1, -0.12], 22: [0.1, -1], 23: [0.22, -0.97], 24: [0.08, -1], 29: [-0.12, -1], 35: [-0.96, -0.28], 37: [-0.95, -0.4], 38: [-1, -0.36], 39: [-1, 0.09],
};
export function behind(id: number): XZ {
  if (id >= RING_SIZE) return [0, -1];
  if (ASIDE[id]) return ASIDE[id];
  const [x, z] = normal(id);
  return z > 0.35 ? [-x, -z] : [x, z];
}
