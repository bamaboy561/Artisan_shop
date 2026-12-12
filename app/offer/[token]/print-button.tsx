"use client";

// PDF — через печать браузера: «Сохранить как PDF».
export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="h-10 rounded-xl border border-stone-300 px-4 text-sm font-medium text-stone-700 hover:border-stone-900"
    >
      Скачать PDF
    </button>
  );
}
