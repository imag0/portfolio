import { CARD_NAMES, STAT_NAMES, type CardType, type Stat } from "./types";
import type { Ability } from "./pools";

/** Что делает способность: текст правила для телефона, нужна ли цель, влияет ли она только на голосование. */
type Info = { rule: string; target?: true; voteOnly?: true };

const WHAT: Record<CardType, string> = {
  profession: "профессию",
  age: "возраст",
  health: "здоровье",
  hobby: "хобби",
  phobia: "фобию",
  baggage: "багаж",
  trait: "характер",
  secret: "секрет",
};
const WHAT_PLURAL: Record<CardType, string> = {
  profession: "профессиями",
  age: "возрастом",
  health: "здоровьем",
  hobby: "хобби",
  phobia: "фобиями",
  baggage: "багажом",
  trait: "характерами",
  secret: "секретами",
};
const STAT_WHAT: Record<string, string> = { f: "еды", h: "здоровья", t: "техники", o: "порядка", m: "духа" };

/** То же самое для всех: строка под названием способности на планшете. */
export function abilityEffect({ effect, arg }: Ability): string {
  const card = CARD_NAMES[arg as CardType]?.toLowerCase();
  const texts: Record<string, string> = {
    immune: "В этом круге не выгнать",
    shield: "В этом круге цель не выгнать",
    double: "Голос за двоих",
    mute: "Цель в этом круге не голосует",
    plus: "Против цели уже один голос",
    open: "Голосуем в открытую",
    expose: "Карта цели на стол",
    swap: `Меняются: ${card}`,
    new: `Новая карта: ${card}`,
    newT: `Новая карта для цели: ${card}`,
    heal: "Здоровье теперь хорошее",
    healT: "Цель теперь здорова",
    sickT: "Цель теперь заразна",
    time: Number(arg) > 0 ? "Плюс минута на споры" : "Споров меньше на 45 секунд",
    silence: "Цель молчит до голосования",
    stat: `${STAT_NAMES[arg[0] as Stat]} +${arg.slice(-1)}`,
    cancel: "Событие круга не считается",
  };
  return texts[effect] ?? "";
}

export function abilityInfo({ effect, arg }: Ability): Info {
  const card = arg as CardType;
  switch (effect) {
    case "immune":
      return { rule: "В этом круге тебя нельзя выгнать.", voteOnly: true };
    case "shield":
      return { rule: "Выбери игрока: в этом круге его нельзя выгнать.", target: true, voteOnly: true };
    case "double":
      return { rule: "В этом круге твой голос считается за два.", voteOnly: true };
    case "mute":
      return { rule: "Выбери игрока: в этом круге он не голосует.", target: true, voteOnly: true };
    case "plus":
      return { rule: "Выбери игрока: против него сразу один голос.", target: true, voteOnly: true };
    case "open":
      return { rule: "В этом круге все увидят, кто за кого голосовал.", voteOnly: true };
    case "expose":
      return {
        rule: arg ? `Выбери игрока: он откроет ${WHAT[card]}. Если уже открыто, то случайную карту.` : "Выбери игрока: он откроет случайную закрытую карту.",
        target: true,
      };
    case "swap":
      return { rule: `Поменяйся ${WHAT_PLURAL[card]} с другим игроком. Обе карты откроются.`, target: true };
    case "new":
      return { rule: `Замени себе ${WHAT[card]} на случайную новую карту.` };
    case "newT":
      return { rule: `Выбери игрока: он получит новую карту вместо старой (меняем ${WHAT[card]}), и её увидят все.`, target: true };
    case "heal":
      return { rule: "Твоё здоровье меняется на хорошее." };
    case "healT":
      return { rule: "Выбери игрока: он выздоровеет, и все это увидят.", target: true };
    case "sickT":
      return { rule: "Выбери игрока: он заболеет чем-нибудь заразным, и все это увидят.", target: true };
    case "time":
      return { rule: Number(arg) > 0 ? "Плюс минута к обсуждению в этом круге." : "Минус 45 секунд от обсуждения в этом круге." };
    case "silence":
      return { rule: "Выбери игрока: он молчит до конца обсуждения. Можно мычать.", target: true };
    case "stat":
      return { rule: `Бункер получает +${arg.slice(-1)} ${STAT_WHAT[arg[0]]} до самого финала.` };
    case "cancel":
      return { rule: "Событие этого круга никак не повлияет на бункер." };
    default:
      return { rule: "" };
  }
}
