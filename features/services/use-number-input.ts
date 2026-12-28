"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Поле числа, которое не перестраивает макет на каждую цифру: значение
// уходит после паузы в наборе, по Enter или уходу с поля. Пока человек
// набирает «1200», шкаф не собирается на 1, 12 и 120 мм.
//
// Пока курсор в поле, набранный текст не трогаем: ни недописанное число
// меньше минимума («2» из «2400»), ни пустое поле, ни поправка макета
// (модули шкафа раскладывают ширину по-своему) не заменяют то, что человек
// набирает. Что в итоге принял макет, поле покажет, когда с него уйдут
// или нажмут Enter.
export function useNumberInput(
  value: number,
  onChange: (value: number) => void,
  { min = 0, delay = 700 }: { min?: number; delay?: number } = {},
) {
  const [text, setText] = useState(String(value));
  const [shown, setShown] = useState(value);
  // editing — для отрисовки, focused — для таймеров (там нужен свежий).
  const [editing, setEditing] = useState(false);
  const focused = useRef(false);
  if (shown !== value) {
    setShown(value);
    if (!editing) setText(String(value));
  }
  const timer = useRef<number | undefined>(undefined);
  const syncTimer = useRef<number | undefined>(undefined);
  const pending = useRef<string | null>(null);
  const latest = useRef({ value, onChange, min });
  useEffect(() => {
    latest.current = { value, onChange, min };
  });

  // Число из набранного текста, если оно уже годится для макета.
  const parse = (raw: string, least: number) => {
    const parsed = Number(raw.replace(",", "."));
    return raw.trim() !== "" && Number.isFinite(parsed) && parsed >= least
      ? parsed
      : null;
  };

  // В паузе набора: отдаём число в макет, только если оно уже не меньше
  // минимума. Текст в поле не меняем.
  const send = useCallback((raw: string) => {
    window.clearTimeout(timer.current);
    pending.current = null;
    const { value: current, onChange: change, min: least } = latest.current;
    const parsed = parse(raw, least);
    if (parsed !== null && parsed !== current) change(parsed);
  }, []);

  // Enter или уход с поля: отдаём число и показываем то, что принял макет
  // (или прежний размер, если набрано меньше минимума / пусто).
  const commit = useCallback(
    (raw: string) => {
      send(raw);
      window.clearTimeout(syncTimer.current);
      syncTimer.current = window.setTimeout(() => {
        if (!focused.current || pending.current === null)
          setText(String(latest.current.value));
      }, 0);
    },
    [send],
  );

  // Ушли со страницы шага, не дождавшись паузы, — набранное не теряем.
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(syncTimer.current);
      if (pending.current !== null) send(pending.current);
    },
    [send],
  );

  return {
    value: text,
    inputMode: "numeric" as const,
    enterKeyHint: "done" as const,
    onFocus: () => {
      focused.current = true;
      setEditing(true);
    },
    onChange: (event: { target: { value: string } }) => {
      const next = event.target.value.replace(/[^\d.,]/g, "");
      setText(next);
      pending.current = next;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => send(next), delay);
    },
    onBlur: (event: { target: { value: string } }) => {
      focused.current = false;
      setEditing(false);
      commit(event.target.value);
    },
    onKeyDown: (event: { key: string; currentTarget: { value: string } }) => {
      if (event.key === "Enter") commit(event.currentTarget.value);
    },
  };
}
