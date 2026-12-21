"use client";
/* eslint-disable @next/next/no-html-link-for-pages,@next/next/no-img-element */
import { useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { tasks, descriptions, StoreLinks } from "./navigation";
const root = "";
const names = ["Зелёный лес", "Лондон голубой", "Сахара крем"];
const keys = [
  "mdf",
  "ldsp",
  "furnitura",
  "hpl-compact-plita",
  "organizaciya-kuhni",
];
export function Intro({
  categories,
  links,
}: {
  categories: { slug: string; name: string }[];
  links: string[];
}) {
  const [slide, show] = useState(0),
    [mode, choose] = useState("tasks");
  const hero = {
    sku: ["3027D", "3011", "30198"][slide],
    gallery: ["/design-preview/product-" + slide + "-0.webp"],
  };
  const cats = keys.flatMap((key, i) => {
    const c = categories.find(
      (c) => c.slug === key || (key === "mdf" && c.slug === "mdf-panels"),
    );
    return c
      ? [
          {
            ...c,
            i,
            image:
              "/design-preview/product-" + [3, 4, 11, 10, 14][i] + "-0.webp",
          },
        ]
      : [];
  });
  return (
    <div className="az-shop">
      <section className="hero">
        <img src={hero.gallery[0]} alt={names[slide]} />
        <div className="wrap">
          <div className="intro">
            <h1>
              Материалы
              <br />и фурнитура
              <br />
              для мебели
            </h1>
            <div className="row">
              <a href="/catalog" className="cta">
                В каталог <ArrowRight />
              </a>
              <a href={root + "/calculator"}>
                Рассчитать распил <ArrowUpRight />
              </a>
            </div>
          </div>
          <a className="spot" href={links[slide]}>
            <span>
              AGT · {hero.sku}
              <strong>{names[slide]}</strong>
            </span>
            <ArrowUpRight />
          </a>
          <div className="controls row">
            <button aria-label="Назад" onClick={() => show((slide + 2) % 3)}>
              <ChevronLeft />
            </button>
            <button aria-label="Далее" onClick={() => show((slide + 1) % 3)}>
              <ChevronRight />
            </button>
            0{slide + 1}
            <span />
            03
          </div>
        </div>
      </section>
      <section className="wrap">
        <div className="heading">
          <h2>Что вам нужно?</h2>
          <a href="/catalog">
            Весь каталог <ArrowRight />
          </a>
        </div>
        <div className="switch">
          <button
            aria-pressed={mode === "tasks"}
            onClick={() => choose("tasks")}
          >
            По задаче
          </button>
          <button
            aria-pressed={mode === "categories"}
            onClick={() => choose("categories")}
          >
            По категориям
          </button>
        </div>
        <div className="cats">
          {cats.map((c) => (
            <a key={c.slug} href={"/catalog/" + c.slug}>
              <img alt="" src={c.image} />
              <strong>
                {mode === "tasks" ? tasks[c.i] : c.name}
                <ArrowUpRight />
              </strong>
              <small>{mode === "tasks" ? c.name : descriptions[c.i]}</small>
            </a>
          ))}
        </div>
        <div className="heading">
          <h2>Декоры по цвету</h2>
        </div>
        <div className="colors">
          {[
            "Зелёный лес",
            "Лондон голубой",
            "Сахара крем",
            "Розовая ромашка",
            "Дуб Коми",
            "Дуб Делано",
            "Тёмно-серый",
            "Кашемир",
          ].map((label, i) => {
            const idx = i === 7 ? 8 : i;
            return (
              <a key={label} href={links[idx]}>
                <img
                  src={"/design-preview/product-" + idx + "-1.webp"}
                  alt=""
                />
                <span>{label}</span>
              </a>
            );
          })}
        </div>
        <div className="heading">
          <h2>Услуги и помощь</h2>
        </div>
        <div className="services">
          <StoreLinks />
        </div>
      </section>
    </div>
  );
}
