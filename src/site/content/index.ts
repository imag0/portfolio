import type { Locale } from "../i18n";
import de from "./de";
import en, { type Dictionary } from "./en";
import nl from "./nl";
import pl from "./pl";

export type { Dictionary };
export const dictionaries: Record<Locale, Dictionary> = { en, pl, de, nl };
