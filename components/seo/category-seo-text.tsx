import { StructuredData } from "@/components/seo/structured-data";
import type { CategorySeoContent } from "@/features/catalog/category-seo-content";
import { faqJsonLd } from "@/lib/seo";

// Текст о разделе и частые вопросы под товарами. Вопросы — обычные
// <details>: открываются без JavaScript, и их видит поисковик.
export function CategorySeoText({
  content,
  className,
}: {
  content: CategorySeoContent;
  className?: string;
}) {
  return (
    <section className={className} aria-labelledby="category-about">
      <StructuredData data={faqJsonLd(content.faq)} />
      <h2 id="category-about">{content.heading}</h2>
      {content.paragraphs.map((paragraph) => (
        <p key={paragraph.slice(0, 32)}>{paragraph}</p>
      ))}
      <h3>Частые вопросы</h3>
      {content.faq.map((item) => (
        <details key={item.question}>
          <summary>{item.question}</summary>
          <p>{item.answer}</p>
        </details>
      ))}
    </section>
  );
}
