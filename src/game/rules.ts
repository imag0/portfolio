import type { Ability } from "./pools";
import { CARD_NAMES, STAT_NAMES, type CardType, type Stat } from "./types";

/** Что делает способность: правило для телефона, нужна ли цель, влияет ли она только на голосование. */
type Info = { rule: string; target?: true; vote?: true };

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
const WHAT_WITH: Record<CardType, string> = {
  profession: "профессиями",
  age: "возрастом",
  health: "здоровьем",
  hobby: "хобби",
  phobia: "фобиями",
  baggage: "багажом",
  trait: "характерами",
  secret: "секретами",
};

/** Для планшета: одна строка под названием способности. */
export function abilityEffect({ effect, arg }: Ability): string {
  const card = CARD_NAMES[arg as CardType]?.toLowerCase();
  const texts: Record<string, string> = {
    immune: "Минус два голоса против себя в ближайшем голосовании",
    shield: "Минус два голоса против цели в ближайшем голосовании",
    double: "Голос за двоих в ближайшем голосовании",
    mute: "Цель пропускает ближайшее голосование",
    plus: "Против цели уже один голос",
    open: "Ближайшее голосование будет открытым",
    expose: "Карта цели на стол",
    swap: `Меняются: ${card}`,
    new: `Новая карта: ${card}`,
    newT: `Новая карта для цели: ${card}`,
    heal: "Здоровье теперь отличное",
    healT: "Цель теперь здорова",
    sickT: "Цель теперь заразна",
    time: Number(arg) > 0 ? "Плюс время на разговор" : "Разговор короче",
    silence: "Цель молчит до голосования",
    stat: `Бункеру: ${STAT_NAMES[arg[0] as Stat]?.toLowerCase()}`,
    cancel: "Сегодняшний кризис наполовину решён",
  };
  return texts[effect] ?? "";
}

export function abilityInfo({ effect, arg }: Ability): Info {
  const card = arg as CardType;
  switch (effect) {
    case "immune":
      return { rule: "В ближайшем голосовании с тебя снимут два голоса.", vote: true };
    case "shield":
      return { rule: "Выбери игрока: в ближайшем голосовании с него снимут два голоса.", target: true, vote: true };
    case "double":
      return { rule: "В ближайшем голосовании твой голос считается за два.", vote: true };
    case "mute":
      return { rule: "Выбери игрока: ближайшее голосование он пропустит.", target: true, vote: true };
    case "plus":
      return { rule: "Выбери игрока: в ближайшем голосовании против него уже есть голос.", target: true, vote: true };
    case "open":
      return { rule: "После ближайшего голосования все увидят, кто за кого голосовал.", vote: true };
    case "expose":
      return { rule: arg ? `Выбери игрока: он откроет ${WHAT[card]}. Если уже открыто, то случайную карту.` : "Выбери игрока: он откроет случайную закрытую карту.", target: true };
    case "swap":
      return { rule: `Поменяйся ${WHAT_WITH[card]} с другим игроком. Бонусы на постах тоже поменяются.`, target: true };
    case "new":
      return { rule: `Замени себе ${WHAT[card]} на новую карту. Бонусы изменятся.` };
    case "newT":
      return { rule: `Выбери игрока: он получит новую карту вместо старой (меняем ${WHAT[card]}), и её увидят все.`, target: true };
    case "heal":
      return { rule: "Твоё здоровье меняется на отличное." };
    case "healT":
      return { rule: "Выбери игрока: он выздоровеет, и все это увидят.", target: true };
    case "sickT":
      return { rule: "Выбери игрока: он заболеет чем-нибудь заразным, и все это увидят.", target: true };
    case "time":
      return { rule: Number(arg) > 0 ? "Плюс минута на ближайший разговор." : "Ближайший разговор станет короче.", vote: true };
    case "silence":
      return { rule: "Выбери игрока: он молчит до ближайшего голосования. Можно мычать.", target: true, vote: true };
    case "stat":
      return { rule: `Бункер сразу получает запас: ${STAT_NAMES[arg[0] as Stat].toLowerCase()}.` };
    case "cancel":
      return { rule: "Сегодняшний кризис станет вдвое легче." };
    default:
      return { rule: "" };
  }
}
