import Image from "next/image";
import Link from "next/link";
import { ProjectCard } from "@/components/ProjectCard";
import { projects } from "@/data/projects";

const navLink = "inline-flex min-h-11 items-center hover:text-white";
const button = "inline-flex min-h-12 items-center justify-center gap-3 border px-5 py-3 text-sm font-bold transition-colors";

export default function Home() {
  return (
    <div className="mx-auto max-w-7xl px-6 md:px-12 lg:px-20">
      <header className="flex flex-wrap items-center justify-between gap-x-6 border-b border-[#c8c0a833] py-3">
        <Link href="/" className="flex min-h-11 items-center gap-3 font-mono text-sm font-bold tracking-[0.16em]">
          <Image src="/logo_echlon.png" width={32} height={32} alt="" className="invert" />
          ECHLON
        </Link>
        <nav aria-label="Primary" className="flex flex-wrap gap-x-5 font-mono text-xs sm:gap-x-8 sm:text-sm">
          <a className={navLink} href="#projects">Projects</a>
          <a className={navLink} href="/nereus">NEREUS RT</a>
          <a className={navLink} href="mailto:hydr0.1mag0@gmail.com">Contact</a>
        </nav>
      </header>

      <main>
        <section className="py-16 sm:py-24 lg:py-28" aria-labelledby="heading">
          <h1 id="heading" className="font-mono text-5xl font-bold tracking-tight sm:text-7xl">Echlon</h1>
          <p className="mt-5 max-w-[25ch] font-sans text-3xl leading-tight tracking-tight text-[#ece7d9] sm:text-5xl">Maritime systems and engineering software.</p>
          <p className="mt-5 max-w-xl font-sans leading-7 text-[#c8c0a8]/80">We develop tools for maritime simulation, vessel-motion prediction and navigation research.</p>
          <a href="#projects" className={`${button} mt-7 border-[#c8c0a8] bg-[#c8c0a8] text-[#06080a] hover:bg-[#ece7d9]`}>
            Explore projects <span aria-hidden="true">↓</span>
          </a>
        </section>

        <section id="projects" aria-labelledby="projects-heading" className="scroll-mt-6 border-t border-[#c8c0a833] py-12 sm:py-16">
          <h2 id="projects-heading" className="mb-7 font-mono text-2xl font-bold tracking-tight sm:text-3xl">Projects</h2>

          <article className="mb-6 grid items-center overflow-hidden border border-[#84d7cd55] bg-[#0c1114] lg:grid-cols-2">
            <div className="p-6 sm:p-9">
              <p className="font-mono text-xs font-semibold tracking-widest text-[#84d7cd] uppercase">Featured project</p>
              <h3 className="mt-3 font-mono text-3xl font-bold tracking-tight text-[#ece7d9] sm:text-4xl">NEREUS RT</h3>
              <p className="mt-3 max-w-md font-sans leading-7 text-[#c8c0a8]/85">Echlon’s physics-informed maritime research platform for real-time vessel trajectory prediction, collision risk assessment and navigation planning in simulation.</p>
              <a href="/nereus" className={`${button} mt-6 border-[#84d7cd88] text-[#84d7cd] hover:bg-[#84d7cd] hover:text-[#06080a]`}>
                Explore NEREUS RT <span aria-hidden="true">→</span>
              </a>
            </div>
            <Image
              src="/nereus/assets/tactical-chart.webp"
              alt="NEREUS RT tactical simulator chart with a predicted vessel path and nearby traffic."
              width={826}
              height={470}
              sizes="(min-width: 1024px) 560px, 100vw"
              className="h-auto w-full border-t border-[#84d7cd44] lg:border-t-0 lg:border-l"
            />
          </article>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((project) => <ProjectCard key={project.name} project={project} />)}
          </div>
        </section>
      </main>

      <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-[#c8c0a833] py-6 font-mono text-xs text-[#c8c0a8]/75">
        <p>© Echlon</p>
        <a href="mailto:hydr0.1mag0@gmail.com" className="underline underline-offset-4 hover:text-white">hydr0.1mag0@gmail.com</a>
      </footer>
    </div>
  );
}
