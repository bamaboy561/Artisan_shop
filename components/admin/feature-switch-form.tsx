import { AdminSubmitButton } from "@/components/admin/admin-submit-button";

// Переключатель новой функции сайта: включить или выключить без новой
// выкладки. action получает поле enabled = "on" | "off".
export function FeatureSwitchForm({
  title,
  text,
  enabled,
  action,
}: {
  title: string;
  text: string;
  enabled: boolean;
  action: (formData: FormData) => Promise<void>;
}) {
  return (
    <section className="surface-glow rounded-[var(--radius-card)] border border-[color:var(--line)] bg-white/82 p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold text-[var(--foreground)]">
          {title}
        </h2>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            enabled
              ? "bg-emerald-100 text-emerald-800"
              : "bg-stone-100 text-stone-600"
          }`}
        >
          {enabled ? "Включено" : "Выключено"}
        </span>
      </div>
      <p className="mt-1 text-sm leading-6 text-[var(--muted)]">{text}</p>
      <form action={action} className="mt-4">
        <input type="hidden" name="enabled" value={enabled ? "off" : "on"} />
        <AdminSubmitButton
          type="submit"
          idleLabel={enabled ? "Выключить" : "Включить"}
          pendingLabel="Сохраняем…"
        />
      </form>
    </section>
  );
}
