import { cn } from "@/lib/utils";

type SectionHeadingProps = {
  title: string;
  description?: string;
  className?: string;
  titleClassName?: string;
  descriptionClassName?: string;
  /** Уровень заголовка; на отдельной странице без своего H1 — "h1". */
  as?: "h1" | "h2";
};

export function SectionHeading({
  title,
  description,
  className,
  titleClassName,
  descriptionClassName,
  as: Heading = "h2",
}: SectionHeadingProps) {
  return (
    <div className={cn("space-y-2", className)}>
      <Heading
        className={cn(
          "text-3xl font-semibold text-[var(--foreground)] sm:text-4xl",
          titleClassName,
        )}
      >
        {title}
      </Heading>
      {description ? (
        <p
          className={cn("text-base text-[var(--muted)]", descriptionClassName)}
        >
          {description}
        </p>
      ) : null}
    </div>
  );
}
