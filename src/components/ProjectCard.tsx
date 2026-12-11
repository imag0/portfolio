import Link from "next/link";
import type { Project } from "@/data/projects";

export function ProjectCard({ project }: { project: Project }) {
  return (
    <article className="flex h-full flex-col border border-[#c8c0a833] p-6">
      <h3 className="font-mono text-lg font-bold">{project.name}</h3>
      <p className="mt-3 flex-1 font-sans text-sm leading-6 text-[#c8c0a8]/80">{project.description}</p>
      {project.href && (
        <Link href={project.href} className="mt-4 inline-flex min-h-11 w-fit items-center gap-2 text-sm underline decoration-[#c8c0a866] underline-offset-4 hover:text-white">
          View {project.name} <span aria-hidden="true">→</span>
        </Link>
      )}
    </article>
  );
}
