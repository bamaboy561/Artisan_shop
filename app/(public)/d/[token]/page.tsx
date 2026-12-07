import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

type PartPageProps = {
  params: Promise<{ token: string }>;
};

// Старые этикетки ведут сюда: страница детали теперь — страница сборки
// всего заказа с открытой карточкой этой детали.
export default async function PartPage({ params }: PartPageProps) {
  const { token } = await params;

  redirect(`/sborka/${encodeURIComponent(decodeURIComponent(token))}`);
}
