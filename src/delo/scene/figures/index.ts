import type { PieceId } from "../../content";
import { capybara, pigeon, raccoon, toad } from "./beasts";
import { duck, goose } from "./birds";
import { boots, cabrio, cement, dumpling, suitcase } from "./things";
import type { Model } from "./common";

export type { Limb } from "./common";
export const FIGURES: Record<PieceId, Model> = { cadillac: cabrio, goose, suitcase, shoe: cement, boots, dumpling, duck, raccoon, pigeon, toad, capybara };
