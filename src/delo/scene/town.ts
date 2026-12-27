import type * as THREE from "three";

/** Что куплено на клетке и как это показать. */
export type AssetLook = { owner: string | null; level: number; rent: number; price: number; shut?: boolean };

/** Что меняется на островах от круга к кругу; в городе null. */
export type World = { guide: number; ship: number; lava: number } | null;

/** Город, по которому ходят фигурки: прежнее кольцо (city.ts), склон (hill.ts) или острова (isles.ts); режиссёру всё равно, какой перед ним. */
export interface Town {
  readonly root: THREE.Group;
  /** тень города запечена: её пора перерисовать */
  stale: boolean;
  /** всё на одной высоте: камере не надо подниматься за фигуркой */
  readonly level: boolean;
  /** Середина клетки. */
  spot(cell: number): THREE.Vector3;
  /** Где стоит фигурка: до четырёх на клетке, чтобы не слипались. */
  stand(cell: number, slot: number, of: number): THREE.Vector3;
  /** Где стоит дом клетки: сюда смотрит камера, когда его покупают. */
  home(cell: number): THREE.Vector3;
  /** Перерисовывает дом и клетку, если изменились хозяин, уровень или дань. */
  dress(id: number, look: AssetLook | null, hop?: boolean): void;
  /** Что обязано поместиться в общий план и с каких углов на него смотреть. */
  readonly frame: { points: THREE.Vector3[]; tilts: number[] };
  /** Путь парома: q от 0 до 1. */
  sail(from: number, to: number, q: number): THREE.Vector3;
  /** Длинный перегон между соседними клетками: фигурка едет по нему, а не шагает. */
  way(from: number, to: number): THREE.Vector3[] | null;
  /** По перегону едут сидя (вагончик), а не идут. */
  readonly glides: boolean;
  /** Куда повернулся Дон, где дирижабль, насколько накалился вулкан. */
  world(state: World): void;
  /** Где вершина вулкана. */
  readonly peak: THREE.Vector3 | null;
  /** Извержение: k от 0 до 1, вне извержения 0. */
  erupt(k: number): void;
  /** Перегон занят: под фигуркой едет вагончик. */
  carry(at: THREE.Vector3 | null): void;
  tick(t: number, dt: number): void;
}
