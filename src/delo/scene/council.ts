import * as THREE from "three";
import { actor, colorOf, show, type Cast, type Show } from "./acts";
import { Build, ease, mix, out, part, pop, signboard } from "./kit";
import { makePerson } from "./pieces";
import { Bills, Confetti, makeEnvelope, makeVan } from "./props";

/** Семейный совет и инкассаторский фургон. */

type Paper = { title: string; text: string };
type Vote = { pid: number; on: number; stake: number };

const donOf = () => {
  const don = makePerson({ suit: "#2a2d33", tie: "#d7263d", hat: "#d7263d", moustache: true });
  don.scale.setScalar(1.35);
  don.position.set(0, 0, -2.6);
  return don;
};

/** Бумага с законом на подставке. */
function paper(title: string, side: number) {
  const group = new THREE.Group();
  const board = signboard(title.toUpperCase(), 4.7, 1.35, side < 0 ? "#0b6b3a" : "#1f4f9c", "#ffffff", "#ffd23e");
  board.position.y = 3.35;
  const legs = new Build().cyl(0.09, 0.09, 2.7, -1.7, 0, -0.1, "#7a4520", 12).cyl(0.09, 0.09, 2.7, 1.7, 0, -0.1, "#7a4520", 12);
  // ящик для конвертов под каждой бумагой
  legs.rbox(2, 0.9, 1.2, 0.08, 0, 0, 0.5, side < 0 ? "#0f8a4c" : "#2f6bc4").rbox(1.3, 0.06, 0.16, 0.02, 0, 0.88, 0.5, "#14161a");
  group.add(board, legs.mesh());
  group.position.set(side * 4.3, 0, -0.9);
  return { group, board };
}

export function councilStill(cast: Cast, laws: Paper[], ready: number[]): Show {
  const group = new THREE.Group();
  const don = donOf();
  group.add(don, paper(laws[0].title, -1).group, paper(laws[1].title, 1).group);
  const ids = [...cast.keys()];
  const gap = Math.min(2.7, 9 / ids.length);
  const people = ids.map((id, i) => {
    const x = (i - (ids.length - 1) / 2) * gap;
    const who = actor(cast.get(id), 0.95);
    who.group.position.set(x, 0, 2.3);
    group.add(who.group);
    // решил: конверт заклеен и лежит перед ним
    const letter = ready.includes(id) ? makeEnvelope(colorOf(cast, id)) : null;
    if (letter) {
      letter.scale.setScalar(0.75);
      letter.position.set(x + 0.15, 0.06, 3.7);
      letter.rotation.x = -1.1;
      group.add(letter);
    }
    return { g: who.group, done: !!letter };
  });
  return show(
    group,
    (t) => {
      don.position.y = Math.abs(Math.sin(t * 1.6)) * 0.07;
      don.rotation.y = Math.sin(t * 0.7) * 0.4;
      people.forEach(({ g, done }, i) => (g.position.y = done ? 0 : Math.abs(Math.sin(t * 3 + i)) * 0.2));
    },
    { eye: [5.6, 12.4, 1.9, 7.6], veil: 0.8, table: true },
  );
}

/** Вскрытие: конверты летят в ящики, суммы открываются, проигравшая бумага падает. */
export function lawShow(cast: Cast, data: Record<string, unknown>): Show {
  const laws = data.laws as Paper[];
  const votes = data.votes as Vote[];
  const won = Number(data.won);
  const sums = data.sums as number[];
  const group = new THREE.Group();
  const don = donOf();
  const sides = laws.map((x, i) => paper(x.title, i ? 1 : -1));
  group.add(don, ...sides.map((x) => x.group));
  const letters = votes.map((vote) => {
    const same = votes.filter((x) => x.on === vote.on);
    const i = same.indexOf(vote);
    const who = actor(cast.get(vote.pid), 0.82);
    const base = vote.on ? 4.3 : -4.3;
    const x = base + (i - (same.length - 1) / 2) * Math.min(1.9, 5 / same.length);
    who.group.position.set(x, 0, 2.6);
    const letter = makeEnvelope(colorOf(cast, vote.pid));
    const tag = signboard(vote.stake ? `$${vote.stake}` : "ГОЛОС", 1.6, 0.62, "#ffffff", "#14161a", colorOf(cast, vote.pid));
    group.add(who.group, letter, tag);
    return { letter, tag, who, x, base, on: vote.on };
  });
  const totals = sums.map((sum, i) => {
    const board = signboard(`$${sum}`, 2.6, 0.95, i === won ? "#ffd23e" : "#54606b", i === won ? "#14161a" : "#ffffff");
    board.position.set(i ? 4.3 : -4.3, 4.75, -0.7);
    group.add(board);
    return board;
  });
  const stamp = signboard("ПРИНЯТО", 3.2, 0.95, "#d7263d", "#ffffff", "#ffffff");
  const confetti = new Confetti(120);
  group.add(stamp, confetti.mesh);
  return show(
    group,
    (t, total) => {
      const open = part(t, total * 0.4, total * 0.4 + 0.4);
      const end = part(t, total * 0.58, total * 0.58 + 0.45);
      letters.forEach(({ letter, tag, who, x, base, on }, i) => {
        const k = ease(part(t, 0.3 + i * 0.16, 1.1 + i * 0.16));
        letter.position.set(mix(x, base, k), mix(1.6, 0.9, k) + Math.sin(k * Math.PI) * 2.2, mix(3, -0.4, k));
        letter.rotation.set(-0.4, k * Math.PI * 2, 0);
        letter.scale.setScalar(mix(0.8, 0.45, k));
        letter.visible = k < 1;
        tag.visible = open > 0;
        tag.scale.setScalar(Math.max(0.001, pop(open)));
        tag.position.set(x, 2.35, 2.9);
        who.group.position.y = end > 0 && on === won ? Math.abs(Math.sin(t * 6 + i)) * 0.6 : 0;
        who.group.rotation.x = end > 0 && on !== won ? -ease(end) * 0.5 : 0;
      });
      totals.forEach((b) => b.scale.setScalar(Math.max(0.001, pop(open))));
      const lose = sides[1 - won].group;
      lose.rotation.x = -ease(end) * 1.25;
      sides[won].group.position.y = Math.sin(end * Math.PI) * 0.7;
      stamp.visible = end > 0;
      stamp.scale.setScalar(mix(2.4, 1, out(end)));
      stamp.position.set((won ? 4.3 : -4.3) + 1.1, 3.35, 0.1);
      stamp.rotation.z = 0.14;
      confetti.burst(t - total * 0.58, won ? 4.3 : -4.3, 2);
      don.rotation.y = ease(end) * (won ? 0.7 : -0.7);
    },
    { eye: [5.2, 12.8, 2.2, 8.6], veil: 0.82, table: true },
  );
}

// ---------- фургон ----------

/** Замок ещё не поддался: фургон трясёт. */
export function vanStill(cast: Cast, pid: number): Show {
  const group = new THREE.Group();
  const who = actor(cast.get(pid), 1.35);
  const van = makeVan();
  van.group.scale.setScalar(1.75);
  group.add(who.group, van.group);
  return show(
    group,
    (t) => {
      // задом к игроку: двери там
      van.group.position.set(1.7, 0, -0.5);
      van.group.rotation.set(0, 2.35, Math.sin(t * 17) * 0.012);
      who.group.position.set(-3.4, Math.abs(Math.sin(t * 7)) * 0.16, 1.2);
      who.group.rotation.y = 1.1;
    },
    { eye: [4.6, 12.4, 1.8], veil: 0.76, table: true },
  );
}

export function vanShow(cast: Cast, pid: number, share: number): Show {
  const { group } = vanStillParts(cast, pid);
  const bills = new Bills(Math.round(20 + share * 0.9), 1);
  group.root.add(bills.mesh);
  return show(
    group.root,
    (t, total) => {
      const open = out(part(t, 0.25, 0.7));
      group.van.open(open);
      group.van.group.position.set(1.7 + ease(part(t, total * 0.72, total)) * 14, Math.abs(Math.sin(t * 20)) * 0.05 * open, -0.5);
      group.van.group.rotation.set(0, 2.35, 0);
      group.who.position.set(-3.4, Math.abs(Math.sin(t * 6)) * 0.7 * open, 1.2);
      group.who.rotation.y = 1.1;
      bills.place((i, d) => {
        const start = 0.4 + (i / bills.count) * total * 0.4;
        const k = part(t, start, start + 0.8);
        if (k <= 0 || k >= 1) return void d.position.set(0, -60, 0);
        d.position.set(mix(-0.1, -3.4, k), 1.8 + Math.sin(k * Math.PI) * (1.2 + (i % 7) * 0.35) - k * 0.8, mix(0.9, 1.2 + ((i % 5) - 2) * 0.4, k));
        d.rotation.set(k * 7 + i, i, k * 5);
      });
    },
    { eye: [4.6, 12.4, 1.8], veil: 0.76, table: true },
  );
}

function vanStillParts(cast: Cast, pid: number) {
  const root = new THREE.Group();
  const who = actor(cast.get(pid), 1.35);
  const van = makeVan();
  van.group.scale.setScalar(1.75);
  root.add(who.group, van.group);
  return { group: { root, who: who.group, van } };
}
