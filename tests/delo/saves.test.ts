import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { aboutGame, addGame, dropGame, noteGame, offered, savedGames, sealFor, whenSaved } from "../../src/delo/ui/saves";
import type { PublicView } from "../../src/delo/view";

const box = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) };

const seat = (n: number) => ({ code: String(10000 + n), token: `t${n}` });
const view = (phase: PublicView["phase"], round = 1) => ({ phase, round, players: [{ name: "Оля", piece: "goose", color: 0, clean: 500 }] }) as unknown as PublicView;
const codes = () => savedGames().map((s) => s.code);

describe("Сохранённые партии на планшете", () => {
  beforeEach(() => box.clear());
  it("новая партия не вытесняет начатую", () => {
    addGame(seat(1));
    noteGame(seat(1), view("play", 7), "копия1");
    addGame(seat(2));
    noteGame(seat(2), view("play", 2), "копия2");
    assert.deepEqual(new Set(codes()), new Set(["10001", "10002"]));
    assert.equal(sealFor("10001"), "копия1");
    const old = savedGames().find((s) => s.code === "10001")!;
    assert.match(aboutGame(old), /^круг 7, сегодня в /);
    assert.ok(!JSON.stringify(savedGames()).includes("500"), "денег в списке нет");
  });
  it("пустые прихожие и доигранные партии не копятся", () => {
    addGame(seat(1));
    noteGame(seat(1), view("lobby"), "копия");
    addGame(seat(2));
    noteGame(seat(2), view("final"), "копия");
    addGame(seat(3));
    assert.deepEqual(codes(), ["10003"]);
    noteGame(seat(3), { ...view("lobby"), players: [] }, "копия");
    assert.deepEqual(offered(), [], "пустую прихожую не предлагаем");
    assert.equal(sealFor("10001"), null);
    assert.equal(sealFor("10002"), null);
  });
  it("удалённую партию запоздалый ответ не вернёт", () => {
    addGame(seat(4));
    noteGame(seat(4), view("play"), "копия");
    dropGame("10004");
    noteGame(seat(4), view("play"), "копия");
    assert.deepEqual(codes(), []);
    assert.equal(sealFor("10004"), null);
  });
  it("партия, начатая до этого обновления, переезжает вместе с копией", () => {
    box.set("delo-host", JSON.stringify(seat(5)));
    box.set("delo-seal", "старая копия");
    assert.deepEqual(codes(), ["10005"]);
    assert.deepEqual(codes(), ["10005"]);
    assert.equal(sealFor("10005"), "старая копия");
    assert.ok(!box.has("delo-host") && !box.has("delo-seal"));
  });
  it("испорченная запись не ломает главный экран", () => {
    box.set("delo-saves", "{");
    assert.deepEqual(savedGames(), []);
    box.set("delo-saves", '[null,{"code":"1"}]');
    assert.deepEqual(savedGames(), []);
  });
  it("когда сохранили", () => {
    const now = new Date(2026, 11, 28, 21, 0).getTime();
    assert.match(whenSaved(new Date(2026, 11, 28, 9, 5).getTime(), now), /^сегодня в 0?9:05$/);
    assert.match(whenSaved(new Date(2026, 11, 27, 23, 59).getTime(), now), /^вчера в 23:59$/);
    assert.equal(whenSaved(new Date(2026, 11, 20).getTime(), now), "20 декабря");
  });
});
