"use client";
import dynamic from "next/dynamic";
const RoomPlanner = dynamic(
  () =>
    import("@/features/constructor/room-planner").then((m) => m.RoomPlanner),
  {
    ssr: false,
    loading: () => (
      <p className="p-6" role="status">
        Загружаем планировку комнаты…
      </p>
    ),
  },
);
export default function RoomPage() {
  return <RoomPlanner studio />;
}
