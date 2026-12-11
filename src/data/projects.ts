export interface Project {
  name: string;
  description: string;
  href?: string;
}

export const projects: Project[] = [
  {
    name: "NavSight",
    href: "/navsight",
    description: "Navigation assistance for the SMMM ship-manoeuvring simulator, with live charts, route editing and wheel-over guidance.",
  },
  {
    name: "StowMaster",
    description: "Software for automated container stowage planning.",
  },
  {
    name: "MorseChat",
    href: "/morse",
    description: "A web messaging application built around Morse code.",
  },
  {
    name: "Deadman",
    description: "A software orchestration tool.",
  },
  {
    name: "Zenith",
    description: "A media player with gesture controls and reactive visualisations.",
  },
];
