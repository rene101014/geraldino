import Link from "next/link";
import { StatusBadge } from "@/components/oficina/job-parts";
import { formatDay, type OfficeJob } from "@/lib/oficina/shared";

export function JobGroup({
  title,
  jobs,
  showDate = false,
}: {
  title: string;
  jobs: OfficeJob[];
  showDate?: boolean;
}) {
  return (
    <section>
      <h2 className="font-semibold first-letter:uppercase">{title}</h2>
      <ul className="mt-3 divide-y divide-border rounded-xl border border-border bg-card">
        {jobs.map((j) => (
          <li key={j.id}>
            <Link
              href={`/oficina/${j.id}`}
              className="flex items-center justify-between gap-4 px-4 py-4 hover:bg-muted"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{j.title}</span>
                <span className="block truncate text-sm text-muted-foreground">
                  {[j.client_name, showDate ? formatDay(j.shoot_date) : null, j.shoot_time, j.location].filter(Boolean).join(", ")}
                </span>
              </span>
              <StatusBadge job={j} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
